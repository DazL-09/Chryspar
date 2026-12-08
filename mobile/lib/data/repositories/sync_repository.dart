import 'dart:convert';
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

  /// Generate UUID v4 locally (ADR-006)
  String generateUUID() => _uuid.v4();

  /// Upload optional QRIS payment proof to POST /api/v1/media/upload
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

  /// Enqueue and save a Shift locally (ADR-007)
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
  }) async {
    // 1. Save or update to Drift SQLite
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

    // 2. Prepare payload matching POST /api/v1/sync/batch format
    final payloadMap = {
      'id': shiftId,
      'store_id': storeId,
      'user_id': userId,
      'start_cash': startCash.toInt(),
      'actual_cash': actualCash?.toInt(),
      'status': status,
      'opened_at': openedAt.toIso8601String(),
      'closed_at': closedAt?.toIso8601String(),
    };

    // 3. Enqueue to SyncOutbox (ADR-006)
    await database.into(database.syncOutbox).insert(
          SyncOutboxCompanion.insert(
            recordId: shiftId,
            recordType: 'SHIFT',
            payloadJson: jsonEncode(payloadMap),
            createdAt: DateTime.now(),
          ),
        );
  }

  /// Enqueue and save an Order locally with atomic local stock deduction (ADR-004 & ADR-005)
  Future<void> saveAndEnqueueOrder({
    required String orderId,
    required String shiftId,
    required String invoiceNumber,
    required BigInt totalAmount,
    required String paymentMethod,
    required BigInt paymentAmount,
    required BigInt changeAmount,
    String? qrisProofUrl,
    required DateTime createdAt,
    required List<Map<String, dynamic>> items,
  }) async {
    await database.transaction(() async {
      // 1. Save Order to Drift SQLite
      await database.into(database.localOrders).insert(
            LocalOrdersCompanion.insert(
              id: orderId,
              shiftId: shiftId,
              invoiceNumber: invoiceNumber,
              totalAmount: totalAmount,
              paymentMethod: paymentMethod,
              paymentAmount: paymentAmount,
              changeAmount: Value(changeAmount),
              qrisProofUrl: Value(qrisProofUrl),
              createdAt: createdAt,
              isSynced: const Value(false),
            ),
          );

      // 2. Save Order Items & deduct local stock (FR-POS-03)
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

      // 3. Prepare payload matching POST /api/v1/sync/batch format
      final payloadMap = {
        'id': orderId,
        'client_order_uuid': orderId,
        'shift_id': shiftId,
        'invoice_number': invoiceNumber,
        'total_amount': totalAmount.toInt(),
        'payment_method': paymentMethod,
        'payment_amount': paymentAmount.toInt(),
        'change_amount': changeAmount.toInt(),
        if (qrisProofUrl != null && qrisProofUrl.isNotEmpty)
          'qris_proof_url': qrisProofUrl,
        'created_at_client': createdAt.toIso8601String(),
        'items': items
            .map((i) => {
                  'id': i['id'] ?? generateUUID(),
                  'product_id': i['product_id'],
                  'quantity': (i['quantity'] as num).toInt(),
                  'unit_price': (i['unit_price'] as num).toInt(),
                })
            .toList(),
      };

      // 4. Enqueue to SyncOutbox (ADR-006)
      await database.into(database.syncOutbox).insert(
            SyncOutboxCompanion.insert(
              recordId: orderId,
              recordType: 'ORDER',
              payloadJson: jsonEncode(payloadMap),
              createdAt: DateTime.now(),
            ),
          );
    });
  }

  /// Build ordered batch envelope: shifts(OPEN) -> orders -> shifts(CLOSED)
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

  /// Sync a single chunk (<= 50 records) to POST /api/v1/sync/batch
  Future<SyncResult> syncChunk({
    required List<SyncOutboxData> chunk,
    required String token,
  }) async {
    final idToType = <String, String>{};
    final body = buildOrderedBatchEnvelope(chunk, idToType);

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

      final recordsToRemove = [...accepted, ...duplicate];
      for (final recId in recordsToRemove) {
        await database.removeOutboxRecord(recId);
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

  /// Sync all pending outbox records in chunks of max 50 records (ADR-006)
  Future<SyncResult> syncPendingBatch({required String token}) async {
    final pendingList = await database.getPendingOutbox();
    if (pendingList.isEmpty) {
      return SyncResult(success: true, processed: 0);
    }

    const int maxBatchSize = 50;
    final allAccepted = <String>[];
    final allDuplicate = <String>[];
    final allRejected = <Map<String, dynamic>>[];
    int totalProcessed = 0;

    try {
      for (var i = 0; i < pendingList.length; i += maxBatchSize) {
        final end = (i + maxBatchSize < pendingList.length) ? i + maxBatchSize : pendingList.length;
        final chunk = pendingList.sublist(i, end);
        final res = await syncChunk(chunk: chunk, token: token);
        if (!res.success) {
          return res;
        }
        totalProcessed += res.processed;
        allAccepted.addAll(res.accepted);
        allDuplicate.addAll(res.duplicate);
        allRejected.addAll(res.rejected);
      }

      return SyncResult(
        success: true,
        processed: totalProcessed,
        accepted: allAccepted,
        duplicate: allDuplicate,
        rejected: allRejected,
      );
    } catch (e) {
      return SyncResult(
        success: false,
        errorMessage: 'Gagal menghubungi server: $e',
      );
    }
  }

  /// Download and incrementally sync categories from server (?updated_since=)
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

  /// Download and incrementally sync product catalog (+ categories) from server (?updated_since=)
  Future<int> refreshCatalogFromServer({
    required String token,
    required String storeId,
    DateTime? updatedSince,
  }) async {
    try {
      await refreshCategoriesFromServer(token: token, updatedSince: updatedSince);

      final since = updatedSince ?? _lastProductSyncAt;
      final queryParams = <String, dynamic>{'store_id': storeId};
      if (since != null) {
        queryParams['updated_since'] = since.toUtc().toIso8601String();
      }

      final response = await dio.get(
        '$baseUrl${ApiConstants.products}',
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
        final products = list.map((item) {
          final priceBigInt = BigInt.tryParse(item['selling_price'].toString()) ?? BigInt.zero;
          final stockInt = (item['current_stock'] as num?)?.toInt() ?? 0;
          return LocalProduct(
            id: item['id'],
            name: item['name'],
            barcode: item['barcode'],
            sellingPrice: priceBigInt,
            categoryName: item['category_name'],
            currentStock: stockInt,
            isActive: item['is_active'] ?? true,
          );
        }).toList();

        if (products.isNotEmpty) {
          await database.upsertProducts(products);
        }
        _lastProductSyncAt = DateTime.now().toUtc();
        return products.length;
      }
      return 0;
    } catch (e) {
      return 0;
    }
  }

  /// Incrementally sync real store stock from GET /api/v1/inventory/stock?store_id=&updated_since=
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

  /// Submit Owner/Manager Stock Adjustment to POST /api/v1/inventory/adjustments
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
}
