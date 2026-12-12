import 'dart:convert';
import 'dart:io';
import 'package:dio/dio.dart';
import 'package:drift/drift.dart';
import 'package:uuid/uuid.dart';
import '../local/database.dart';
import '../../core/constants/api_constants.dart';

class SyncResult {
  final bool success;
  final int processed;
  final List<String> accepted;
  final List<String> duplicate;
  final List<Map<String, dynamic>> rejected;
  final String? errorMessage;

  SyncResult({
    required this.success,
    this.processed = 0,
    this.accepted = const [],
    this.duplicate = const [],
    this.rejected = const [],
    this.errorMessage,
  });
}

class SyncRepository {
  final AppDatabase database;
  final Dio dio;
  final String baseUrl;
  final Uuid _uuid = const Uuid();
  DateTime? _lastProductSyncAt;
  DateTime? _lastCategorySyncAt;
  DateTime? _lastStockSyncAt;

  SyncRepository({
    required this.database,
    Dio? client,
    String? baseUrl,
  })  : dio = client ?? Dio(),
        baseUrl = baseUrl ?? ApiConstants.defaultBaseUrl;

  String generateUUID() => _uuid.v4();

  Future<String?> uploadQrisProof({
    required String token,
    String? deviceFingerprint,
    required String fileName,
    required String contentType,
    required String dataBase64,
  }) async {
    try {
      final response = await dio.post(
        '$baseUrl${ApiConstants.mediaUpload}',
        data: {
          'folder': 'qris-proofs',
          'file_name': fileName,
          'content_type': contentType,
          'data_base64': dataBase64,
        },
        options: Options(
          headers: {
            'Content-Type': 'application/json',
            if (token.isNotEmpty) 'Authorization': 'Bearer $token',
            if (deviceFingerprint != null && deviceFingerprint.isNotEmpty)
              'X-Device-Fingerprint': deviceFingerprint,
          },
        ),
      );
      if (response.data is Map && response.data['success'] == true) {
        return response.data['data']?['image_url'] as String?;
      }
      return null;
    } catch (_) {
      return null;
    }
  }

  Future<void> saveAndEnqueueShift({
    required String shiftId,
    required String storeId,
    required String userId,
    required String cashierName,
    required BigInt startCash,
    BigInt? actualCash,
    required String status,
    required DateTime openedAt,
    DateTime? closedAt,
    bool enqueueSync = true,
  }) async {
    await database.into(database.localShifts).insertOnConflictUpdate(
          LocalShiftsCompanion.insert(
            id: shiftId,
            storeId: storeId,
            userId: userId,
            cashierName: cashierName,
            startCash: startCash,
            actualCash: Value(actualCash),
            status: Value(status),
            openedAt: openedAt,
            closedAt: Value(closedAt),
            isSynced: const Value(false),
          ),
        );

    if (!enqueueSync) return;

    await database.deletePendingOutboxByRecord(shiftId, 'SHIFT');

    final payloadMap = {
      'id': shiftId,
      'store_id': storeId,
      'user_id': userId,
      'start_cash': startCash.toInt(),
      'actual_cash': actualCash?.toInt(),
      'status': status,
      'opened_at': openedAt.toUtc().toIso8601String(),
      'closed_at': closedAt?.toUtc().toIso8601String(),
    };

    await database.into(database.syncOutbox).insert(
          SyncOutboxCompanion.insert(
            recordId: shiftId,
            recordType: 'SHIFT',
            payloadJson: jsonEncode(payloadMap),
            createdAt: DateTime.now(),
          ),
        );
  }

  Future<void> saveAndEnqueueOrder({
    required String orderId,
    required String shiftId,
    required String invoiceNumber,
    required BigInt totalAmount,
    required String paymentMethod,
    required BigInt paymentAmount,
    required BigInt changeAmount,
    int? subtotal,
    int taxAmount = 0,
    List<Map<String, dynamic>> taxBreakdown = const [],
    String? cashierId,
    String? qrisProofUrl,
    String? customerName,
    required DateTime createdAt,
    required List<Map<String, dynamic>> items,
    bool enqueueSync = true,
  }) async {
    await database.transaction(() async {
      await database.into(database.localOrders).insert(
            LocalOrdersCompanion.insert(
              id: orderId,
              shiftId: shiftId,
              invoiceNumber: invoiceNumber,
              subtotal: Value(subtotal != null ? BigInt.from(subtotal) : null),
              taxAmount: Value(BigInt.from(taxAmount)),
              taxBreakdownJson: Value(taxBreakdown.isNotEmpty ? jsonEncode(taxBreakdown) : null),
              totalAmount: totalAmount,
              paymentMethod: paymentMethod,
              paymentAmount: paymentAmount,
              changeAmount: Value(changeAmount),
              qrisProofUrl: Value(qrisProofUrl),
              customerName: Value(customerName?.trim().isNotEmpty == true ? customerName!.trim() : null),
              createdAt: createdAt,
              isSynced: const Value(false),
            ),
          );

      for (final it in items) {
        final itemId = it['id'] as String? ?? generateUUID();
        final qty = (it['quantity'] as num).toInt();
        final productId = it['product_id'] as String;
        await database.into(database.localOrderItems).insert(
              LocalOrderItemsCompanion.insert(
                id: itemId,
                orderId: orderId,
                productId: productId,
                productName: it['product_name'] as String,
                quantity: qty,
                unitPrice: BigInt.from(it['unit_price'] as num),
                subtotal: BigInt.from(it['subtotal'] as num),
              ),
            );
        await database.deductLocalStock(productId, qty);
      }

      final payloadMap = {
        'id': orderId,
        'client_order_uuid': orderId,
        'shift_id': shiftId,
        if (cashierId != null && cashierId.isNotEmpty)
          'cashier_id': cashierId,
        'invoice_number': invoiceNumber,
        'total_amount': totalAmount.toInt(),
        'payment_method': paymentMethod,
        'payment_amount': paymentAmount.toInt(),
        'change_amount': changeAmount.toInt(),
        if (qrisProofUrl != null && qrisProofUrl.isNotEmpty)
          'qris_proof_url': qrisProofUrl,
        if (customerName != null && customerName.trim().isNotEmpty)
          'customer_name': customerName.trim(),
        'created_at_client': createdAt.toUtc().toIso8601String(),
        'items': items
            .map((i) => {
                  'id': i['id'] ?? generateUUID(),
                  'product_id': i['product_id'],
                  'quantity': (i['quantity'] as num).toInt(),
                  'unit_price': (i['unit_price'] as num).toInt(),
                })
            .toList(),
      };

      if (enqueueSync) {
        await database.into(database.syncOutbox).insert(
              SyncOutboxCompanion.insert(
                recordId: orderId,
                recordType: 'ORDER',
                payloadJson: jsonEncode(payloadMap),
                createdAt: DateTime.now(),
              ),
            );
      }
    });
  }

  Map<String, dynamic> buildOrderedBatchEnvelope(
    List<SyncOutboxData> chunk,
    Map<String, String> idToTypeOut,
  ) {
    final openShifts = <Map<String, dynamic>>[];
    final orders = <Map<String, dynamic>>[];
    final closedShifts = <Map<String, dynamic>>[];

    for (final item in chunk) {
      try {
        final decoded = jsonDecode(item.payloadJson) as Map<String, dynamic>;
        idToTypeOut[item.recordId] = item.recordType;
        if (item.recordType == 'SHIFT') {
          final isClosed = decoded['status'] == 'CLOSED' || decoded['actual_cash'] != null;
          if (isClosed) {
            closedShifts.add(decoded);
          } else {
            openShifts.add(decoded);
          }
        } else if (item.recordType == 'ORDER') {
          orders.add(decoded);
        }
      } catch (_) {}
    }

    return {
      'shifts': [...openShifts, ...closedShifts],
      'orders': orders,
    };
  }

  Future<void> _resolvePendingQrisProofs(
    List<Map<String, dynamic>> orders,
    String token,
    List<SyncOutboxData> chunk,
  ) async {
    for (final order in orders) {
      final raw = order['qris_proof_url'];
      if (raw is! String) continue;
      final trimmed = raw.trim();
      if (trimmed.isEmpty ||
          trimmed.startsWith('http://') ||
          trimmed.startsWith('https://') ||
          trimmed.startsWith('/uploads/')) {
        continue;
      }
      final file = File(trimmed);
      if (!await file.exists()) {
        order.remove('qris_proof_url');
        continue;
      }
      final bytes = await file.readAsBytes();
      final lower = trimmed.toLowerCase();
      final contentType = lower.endsWith('.jpg') || lower.endsWith('.jpeg')
          ? 'image/jpeg'
          : lower.endsWith('.webp')
              ? 'image/webp'
              : 'image/png';
      final fileName = trimmed.split(Platform.pathSeparator).last;
      final uploaded = await uploadQrisProof(
        token: token,
        fileName: fileName,
        contentType: contentType,
        dataBase64: base64Encode(bytes),
      );
      if (uploaded != null && uploaded.isNotEmpty) {
        order['qris_proof_url'] = uploaded;
        final orderId = order['id'] as String?;
        if (orderId != null) {
          for (final item in chunk) {
            if (item.recordType == 'ORDER' && item.recordId == orderId) {
              try {
                final decoded = jsonDecode(item.payloadJson) as Map<String, dynamic>;
                decoded['qris_proof_url'] = uploaded;
                await (database.update(database.syncOutbox)..where((t) => t.id.equals(item.id)))
                    .write(SyncOutboxCompanion(payloadJson: Value(jsonEncode(decoded))));
              } catch (_) {}
              break;
            }
          }
          await (database.update(database.localOrders)..where((t) => t.id.equals(orderId)))
              .write(LocalOrdersCompanion(qrisProofUrl: Value(uploaded)));
        }
      } else {
        order.remove('qris_proof_url');
      }
    }
  }

  Future<void> persistRetryBackoff(List<int> outboxIds) {
    return database.persistOutboxBackoff(outboxIds);
  }

  Future<SyncResult> syncChunk({
    required List<SyncOutboxData> chunk,
    required String token,
  }) async {
    final validChunk = <SyncOutboxData>[];
    final undecodableIds = <int>[];
    for (final item in chunk) {
      try {
        jsonDecode(item.payloadJson);
        validChunk.add(item);
      } catch (_) {
        undecodableIds.add(item.id);
      }
    }
    if (undecodableIds.isNotEmpty) {
      await database.markOutboxRecordsRejected(undecodableIds);
    }

    final idToType = <String, String>{};
    final body = buildOrderedBatchEnvelope(validChunk, idToType);
    final ordersList = (body['orders'] as List).cast<Map<String, dynamic>>();
    await _resolvePendingQrisProofs(ordersList, token, chunk);

    final response = await dio.post(
      '$baseUrl${ApiConstants.syncBatch}',
      data: body,
      options: Options(
        headers: {
          'Content-Type': 'application/json',
          if (token.isNotEmpty) 'Authorization': 'Bearer $token',
        },
      ),
    );

    final data = response.data;
    if (data['success'] == true) {
      final accepted = List<String>.from(data['accepted'] ?? []);
      final duplicate = List<String>.from(data['duplicate'] ?? []);
      final rejected = List<Map<String, dynamic>>.from(data['rejected'] ?? []);

      final acceptedOrDuplicateSet = <String>{...accepted, ...duplicate};
      final rejectedRecordIds = rejected
          .map((r) => r['id']?.toString())
          .whereType<String>()
          .where((id) => id.isNotEmpty)
          .toSet();

      final outboxIdsToRemove = <int>[];
      final outboxIdsToReject = <int>[];

      for (final item in chunk) {
        if (rejectedRecordIds.contains(item.recordId) &&
            !acceptedOrDuplicateSet.contains(item.recordId)) {
          outboxIdsToReject.add(item.id);
        } else if (acceptedOrDuplicateSet.contains(item.recordId)) {
          if (rejectedRecordIds.contains(item.recordId) && item.recordType == 'SHIFT') {
            bool isClosed = false;
            try {
              final decoded = jsonDecode(item.payloadJson) as Map<String, dynamic>;
              isClosed = decoded['status'] == 'CLOSED' || decoded['actual_cash'] != null;
            } catch (_) {}
            if (isClosed) {
              outboxIdsToReject.add(item.id);
            } else {
              outboxIdsToRemove.add(item.id);
            }
          } else {
            outboxIdsToRemove.add(item.id);
          }
        }
      }

      await database.removeOutboxRecordsByIds(outboxIdsToRemove);
      await database.markOutboxRecordsRejected(outboxIdsToReject);

      for (final recId in acceptedOrDuplicateSet) {
        if (rejectedRecordIds.contains(recId)) {
          continue;
        }
        final type = idToType[recId];
        if (type == 'ORDER') {
          await database.markOrderSynced(recId);
        } else if (type == 'SHIFT') {
          await database.markShiftSynced(recId);
        }
      }

      return SyncResult(
        success: true,
        processed: data['processed'] ?? (accepted.length + duplicate.length),
        accepted: accepted,
        duplicate: duplicate,
        rejected: rejected,
      );
    }

    return SyncResult(
      success: false,
      errorMessage: data['message'] ?? 'Sync batch gagal diproses server',
    );
  }

  Future<int> requeueOrphanedUnsyncedRecords() async {
    return database.transaction(() async {
      final outboxRows = await database.select(database.syncOutbox).get();
      final outboxIds = outboxRows.map((r) => r.recordId).toSet();
      var enqueued = 0;

      final unsyncedShifts = await (database.select(database.localShifts)
            ..where((t) => t.isSynced.equals(false)))
          .get();
      for (final s in unsyncedShifts) {
        if (outboxIds.contains(s.id)) continue;
        final payloadMap = {
          'id': s.id,
          'store_id': s.storeId,
          'user_id': s.userId,
          'start_cash': s.startCash.toInt(),
          'actual_cash': s.actualCash?.toInt(),
          'status': s.status,
          'opened_at': s.openedAt.toUtc().toIso8601String(),
          'closed_at': s.closedAt?.toUtc().toIso8601String(),
        };
        await database.into(database.syncOutbox).insert(
              SyncOutboxCompanion.insert(
                recordId: s.id,
                recordType: 'SHIFT',
                payloadJson: jsonEncode(payloadMap),
                createdAt: DateTime.now(),
              ),
            );
        enqueued++;
      }

      final unsyncedOrders = await (database.select(database.localOrders)
            ..where((t) => t.isSynced.equals(false)))
          .get();
      for (final o in unsyncedOrders) {
        if (outboxIds.contains(o.id)) continue;
        final items = await (database.select(database.localOrderItems)
              ..where((t) => t.orderId.equals(o.id)))
            .get();
        if (items.isEmpty) continue;
        final payloadMap = {
          'id': o.id,
          'client_order_uuid': o.id,
          'shift_id': o.shiftId,
          'invoice_number': o.invoiceNumber,
          'total_amount': o.totalAmount.toInt(),
          'payment_method': o.paymentMethod,
          'payment_amount': o.paymentAmount.toInt(),
          'change_amount': (o.changeAmount ?? BigInt.zero).toInt(),
          if (o.qrisProofUrl != null && o.qrisProofUrl!.isNotEmpty)
            'qris_proof_url': o.qrisProofUrl,
          if (o.customerName != null && o.customerName!.trim().isNotEmpty)
            'customer_name': o.customerName!.trim(),
          'created_at_client': o.createdAt.toUtc().toIso8601String(),
          'items': items
              .map((i) => {
                    'id': i.id,
                    'product_id': i.productId,
                    'quantity': i.quantity,
                    'unit_price': i.unitPrice.toInt(),
                  })
              .toList(),
        };
        await database.into(database.syncOutbox).insert(
              SyncOutboxCompanion.insert(
                recordId: o.id,
                recordType: 'ORDER',
                payloadJson: jsonEncode(payloadMap),
                createdAt: DateTime.now(),
              ),
            );
        enqueued++;
      }

      return enqueued;
    });
  }

  Future<int> refreshCategoriesFromServer({
    required String token,
    DateTime? updatedSince,
  }) async {
    try {
      final since = updatedSince ?? _lastCategorySyncAt;
      final queryParams = <String, dynamic>{};
      if (since != null) {
        queryParams['updated_since'] = since.toUtc().toIso8601String();
      }

      final response = await dio.get(
        '$baseUrl${ApiConstants.categories}',
        queryParameters: queryParams,
        options: Options(
          headers: {
            'Authorization': 'Bearer $token',
          },
        ),
      );

      final data = response.data;
      if (data['success'] == true && data['data'] != null) {
        final List<dynamic> list = data['data'];
        final categories = list.map((item) {
          final updatedAtStr = item['updated_at'] as String?;
          return LocalCategory(
            id: item['id'] as String,
            name: item['name'] as String,
            updatedAt: updatedAtStr != null ? DateTime.tryParse(updatedAtStr) : null,
          );
        }).toList();

        if (categories.isNotEmpty) {
          await database.upsertCategories(categories);
        }
        _lastCategorySyncAt = DateTime.now().toUtc();
        return categories.length;
      }
      return 0;
    } catch (e) {
      return 0;
    }
  }

  Future<int> refreshCatalogFromServer({
    required String token,
    required String storeId,
    DateTime? updatedSince,
  }) async {
    await refreshCategoriesFromServer(token: token, updatedSince: updatedSince);

    final since = updatedSince ?? _lastProductSyncAt;
    final queryParams = <String, dynamic>{'store_id': storeId};
    if (since != null) {
      queryParams['updated_since'] = since.toUtc().toIso8601String();
    }

    for (var attempt = 0; attempt < 3; attempt++) {
      try {
        final response = await dio.get(
          '$baseUrl${ApiConstants.products}',
          queryParameters: queryParams,
          options: Options(
            headers: {
              'Authorization': 'Bearer $token',
            },
            receiveTimeout: const Duration(seconds: 60),
          ),
        );

        final data = response.data;
        if (data['success'] != true || data['data'] == null) {
          return 0;
        }
        final List<dynamic> list = data['data'];
        final products = <LocalProduct>[];
        for (final item in list) {
          final id = item['id'];
          final name = item['name'];
          final price = BigInt.tryParse(item['selling_price']?.toString() ?? '');
          if (id is! String || id.isEmpty || name is! String || price == null) {
            continue;
          }
          final rawStock = item['current_stock'];
          products.add(
            LocalProduct(
              id: id,
              name: name,
              barcode: item['barcode']?.toString(),
              sellingPrice: price,
              categoryName: item['category_name']?.toString(),
              currentStock: rawStock is num ? rawStock.toInt() : int.tryParse('$rawStock') ?? 0,
              imageUrl: item['image_url']?.toString(),
              isActive: item['is_active'] != false,
            ),
          );
        }

        if (products.isNotEmpty) {
          await database.upsertProducts(products);
        }
        _lastProductSyncAt = DateTime.now().toUtc();
        return products.length;
      } catch (e) {
        if (attempt == 2 || !_isTransientSyncError(e)) {
          return 0;
        }
        await Future.delayed(Duration(milliseconds: attempt == 0 ? 500 : 1500));
      }
    }
    return 0;
  }

  bool _isTransientSyncError(Object e) {
    if (e is! DioException) return false;
    if (e.type == DioExceptionType.connectionTimeout ||
        e.type == DioExceptionType.sendTimeout ||
        e.type == DioExceptionType.receiveTimeout ||
        e.type == DioExceptionType.connectionError) {
      return true;
    }
    final status = e.response?.statusCode;
    return status != null && status >= 500;
  }

  Future<List<Map<String, dynamic>>> refreshInventoryStockFromServer({
    required String token,
    required String storeId,
    DateTime? updatedSince,
  }) async {
    try {
      final since = updatedSince ?? _lastStockSyncAt;
      final queryParams = <String, dynamic>{'store_id': storeId};
      if (since != null) {
        queryParams['updated_since'] = since.toUtc().toIso8601String();
      }

      final response = await dio.get(
        '$baseUrl${ApiConstants.inventoryStock}',
        queryParameters: queryParams,
        options: Options(
          headers: {'Authorization': 'Bearer $token'},
        ),
      );

      final data = response.data;
      if (data['success'] == true && data['data'] != null) {
        final List<dynamic> list = data['data'];
        await database.transaction(() async {
          for (final item in list) {
            final productId = item['product_id'] as String?;
            final stock = (item['current_stock'] as num?)?.toInt();
            if (productId != null && stock != null) {
              await (database.update(database.localProducts)
                    ..where((tbl) => tbl.id.equals(productId)))
                  .write(LocalProductsCompanion(currentStock: Value(stock)));
            }
          }
        });
        _lastStockSyncAt = DateTime.now().toUtc();
        return list.cast<Map<String, dynamic>>();
      }
      return [];
    } catch (e) {
      return [];
    }
  }

  Future<Map<String, dynamic>> submitStockAdjustment({
    required String token,
    required String storeId,
    required String productId,
    int? actualQuantity,
    int? quantityChange,
    required String reason,
  }) async {
    final payload = <String, dynamic>{
      'product_id': productId,
      'store_id': storeId,
      'reason': reason,
    };
    if (actualQuantity != null) {
      payload['actual_quantity'] = actualQuantity;
    }
    if (quantityChange != null) {
      payload['quantity_change'] = quantityChange;
    }

    final response = await dio.post(
      '$baseUrl${ApiConstants.inventoryAdjustments}',
      data: payload,
      options: Options(
        headers: {'Authorization': 'Bearer $token'},
      ),
    );

    final data = response.data as Map<String, dynamic>;
    if (data['success'] == true && data['data'] != null) {
      final newStock = (data['data']['newStock'] as num?)?.toInt();
      if (newStock != null) {
        await (database.update(database.localProducts)
              ..where((tbl) => tbl.id.equals(productId)))
            .write(LocalProductsCompanion(currentStock: Value(newStock)));
      }
    }
    return data;
  }

  Future<void> pullRecentHistoryAndShifts({
    required String token,
    required String storeId,
    String? deviceFingerprint,
  }) async {
    if (token.isEmpty || storeId.isEmpty) return;
    final headers = <String, dynamic>{
      'Authorization': 'Bearer $token',
      if (deviceFingerprint != null && deviceFingerprint.isNotEmpty)
        'X-Device-Fingerprint': deviceFingerprint,
    };

    try {
      final thirtyDaysAgo = DateTime.now().toUtc().subtract(const Duration(days: 30)).toIso8601String();
      final responses = await Future.wait([
        dio.get(
          '$baseUrl${ApiConstants.shifts}',
          queryParameters: {'store_id': storeId, 'page_size': 10},
          options: Options(headers: headers),
        ),
        dio.get(
          '$baseUrl${ApiConstants.orders}',
          queryParameters: {
            'store_id': storeId,
            'from': thirtyDaysAgo,
            'page_size': 50,
            'include_items': 'true',
          },
          options: Options(headers: headers),
        ),
      ]);

      final shiftsJson = responses[0].data;
      final ordersJson = responses[1].data;

      await database.transaction(() async {
        final unsyncedShiftIds = (await (database.select(database.localShifts)
                  ..where((t) => t.isSynced.equals(false)))
                .get())
            .map((e) => e.id)
            .toSet();
        final unsyncedOrderIds = (await (database.select(database.localOrders)
                  ..where((t) => t.isSynced.equals(false)))
                .get())
            .map((e) => e.id)
            .toSet();

        if (shiftsJson is Map && shiftsJson['success'] == true && shiftsJson['data'] is List) {
          for (final raw in shiftsJson['data'] as List) {
            if (raw is! Map) continue;
            final id = raw['id']?.toString() ?? '';
            if (id.isEmpty || unsyncedShiftIds.contains(id)) continue;
            final openedAt = DateTime.tryParse(raw['opened_at']?.toString() ?? '') ?? DateTime.now().toUtc();
            final closedAt = raw['closed_at'] != null
                ? DateTime.tryParse(raw['closed_at'].toString())
                : null;
            await database.into(database.localShifts).insertOnConflictUpdate(
                  LocalShiftsCompanion.insert(
                    id: id,
                    storeId: raw['store_id']?.toString() ?? storeId,
                    userId: raw['user_id']?.toString() ?? '',
                    cashierName: raw['cashier_name']?.toString() ?? 'Kasir',
                    startCash: BigInt.tryParse(raw['start_cash']?.toString() ?? '0') ?? BigInt.zero,
                    actualCash: Value(
                      raw['actual_cash'] != null
                          ? BigInt.tryParse(raw['actual_cash'].toString())
                          : null,
                    ),
                    status: Value(raw['status']?.toString() ?? 'OPEN'),
                    openedAt: openedAt,
                    closedAt: Value(closedAt),
                    isSynced: const Value(true),
                  ),
                );
          }
        }

        if (ordersJson is Map && ordersJson['success'] == true && ordersJson['data'] is List) {
          for (final raw in ordersJson['data'] as List) {
            if (raw is! Map) continue;
            final id = raw['id']?.toString() ?? '';
            if (id.isEmpty || unsyncedOrderIds.contains(id)) continue;
            final createdAt = DateTime.tryParse(raw['created_at']?.toString() ?? '') ?? DateTime.now().toUtc();
            final rawTaxBreakdown = raw['tax_breakdown'];
            final parsedTaxRateBps = (raw['tax_rate_bps'] as num?)?.toInt() ?? 0;
            final parsedTaxAmount = BigInt.tryParse(raw['tax_amount']?.toString() ?? '0') ?? BigInt.zero;
            final String? taxBreakdownJson;
            if (rawTaxBreakdown is List && rawTaxBreakdown.isNotEmpty) {
              taxBreakdownJson = jsonEncode(rawTaxBreakdown);
            } else if (rawTaxBreakdown is String && rawTaxBreakdown.isNotEmpty) {
              taxBreakdownJson = rawTaxBreakdown;
            } else if (parsedTaxAmount > BigInt.zero && parsedTaxRateBps > 0) {
              taxBreakdownJson = jsonEncode([
                {
                  'name': 'PPN',
                  'rate_bps': parsedTaxRateBps,
                  'tax_mode': raw['tax_mode']?.toString() ?? 'EXCLUSIVE',
                  'amount': parsedTaxAmount.toInt(),
                },
              ]);
            } else {
              taxBreakdownJson = null;
            }
            await database.into(database.localOrders).insertOnConflictUpdate(
                  LocalOrdersCompanion.insert(
                    id: id,
                    shiftId: raw['shift_id']?.toString() ?? '',
                    invoiceNumber: raw['invoice_number']?.toString() ?? id,
                    subtotal: Value(BigInt.tryParse(raw['subtotal']?.toString() ?? '')),
                    taxAmount: Value(parsedTaxAmount),
                    taxBreakdownJson: Value(taxBreakdownJson),
                    totalAmount: BigInt.tryParse(raw['total_amount']?.toString() ?? '0') ?? BigInt.zero,
                    paymentMethod: raw['payment_method']?.toString() ?? 'CASH',
                    paymentAmount: BigInt.tryParse(raw['payment_amount']?.toString() ?? '0') ?? BigInt.zero,
                    changeAmount: Value(
                      raw['change_amount'] != null
                          ? BigInt.tryParse(raw['change_amount'].toString())
                          : null,
                    ),
                    qrisProofUrl: Value(raw['qris_proof_url']?.toString()),
                    customerName: Value(raw['customer_name']?.toString()),
                    createdAt: createdAt,
                    isSynced: const Value(true),
                  ),
                );

            final rawItems = raw['items'];
            if (rawItems is List) {
              for (final item in rawItems) {
                if (item is! Map) continue;
                final itemId = item['id']?.toString() ?? '';
                if (itemId.isEmpty) continue;
                final parsedUnitPrice = BigInt.tryParse(item['unit_price']?.toString() ?? '');
                final parsedSubtotal = BigInt.tryParse(item['subtotal']?.toString() ?? '');
                if (parsedUnitPrice == null || parsedSubtotal == null) {
                  throw FormatException('Harga item histori tidak valid pada order $id');
                }
                await database.into(database.localOrderItems).insertOnConflictUpdate(
                      LocalOrderItemsCompanion.insert(
                        id: itemId,
                        orderId: id,
                        productId: item['product_id']?.toString() ?? '',
                        productName: item['product_name']?.toString() ?? 'Produk',
                        quantity: (item['quantity'] as num?)?.toInt() ?? 1,
                        unitPrice: parsedUnitPrice,
                        subtotal: parsedSubtotal,
                      ),
                    );
              }
            }
          }
        }
      });
    } on FormatException {
      rethrow;
    } catch (_) {}
  }

  Future<List<Map<String, dynamic>>?> refreshStaffFromServer({
    required String token,
    required String storeId,
    required String deviceFingerprint,
    required String storeName,
    required String companyName,
  }) async {
    if (token.isEmpty || storeId.isEmpty) return null;
    try {
      final res = await dio.get(
        '$baseUrl${ApiConstants.storeStaff(storeId)}',
        options: Options(
          headers: {
            'Authorization': 'Bearer $token',
            'X-Device-Fingerprint': deviceFingerprint,
          },
        ),
      );
      if (res.data is Map && res.data['success'] == true) {
        final rawStaff = res.data['data'] as List<dynamic>? ?? const [];
        final cashiers = rawStaff.map((c) => Map<String, dynamic>.from(c as Map)).map((c) {
          return {
            'id': c['id'],
            'name': c['name'],
            'role': c['role'],
            'avatar_url': c['avatar_url'],
            'pin_hash': c['pin_hash'],
            'pin_updated_at': c['pin_updated_at'],
            'failed_attempts': c['failed_attempts'] ?? 0,
            'cooldown_count': c['cooldown_count'] ?? 0,
            'locked_until': c['locked_until'],
            'is_banned': c['is_banned'] ?? false,
            'store_id': storeId,
            'store_name': storeName,
            'company_name': companyName,
          };
        }).toList();
        await database.syncStaffProfiles(cashiers);
        return cashiers;
      }
      return null;
    } catch (_) {
      return null;
    }
  }
}
