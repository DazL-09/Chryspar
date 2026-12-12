import 'dart:convert';
import 'package:drift/drift.dart';
import '../data/local/database.dart';

class JsonBackupService {
  static const int currentVersion = 1;

  Future<String> exportToJson(
    AppDatabase db, {
    Map<String, dynamic>? storeInfo,
  }) async {
    final categories = await db.select(db.localCategories).get();
    final products = await db.select(db.localProducts).get();
    final shifts = await db.select(db.localShifts).get();
    final orders = await db.select(db.localOrders).get();
    final orderItems = await db.select(db.localOrderItems).get();

    final payload = {
      'version': currentVersion,
      'exported_at': DateTime.now().toIso8601String(),
      'store_info': storeInfo,
      'categories': categories
          .map((c) => {
                'id': c.id,
                'name': c.name,
                'updated_at': c.updatedAt?.toIso8601String(),
              })
          .toList(),
      'products': products
          .map((p) => {
                'id': p.id,
                'name': p.name,
                'barcode': p.barcode,
                'selling_price': p.sellingPrice.toInt(),
                'category_name': p.categoryName,
                'current_stock': p.currentStock,
                'image_url': p.imageUrl,
                'is_active': p.isActive,
              })
          .toList(),
      'shifts': shifts
          .map((s) => {
                'id': s.id,
                'store_id': s.storeId,
                'user_id': s.userId,
                'cashier_name': s.cashierName,
                'start_cash': s.startCash.toInt(),
                'actual_cash': s.actualCash?.toInt(),
                'status': s.status,
                'opened_at': s.openedAt.toIso8601String(),
                'closed_at': s.closedAt?.toIso8601String(),
                'is_synced': s.isSynced,
              })
          .toList(),
      'orders': orders
          .map((o) => {
                'id': o.id,
                'shift_id': o.shiftId,
                'invoice_number': o.invoiceNumber,
                'subtotal': o.subtotal?.toInt(),
                'tax_amount': o.taxAmount?.toInt() ?? 0,
                'tax_breakdown': o.taxBreakdownJson != null ? jsonDecode(o.taxBreakdownJson!) : null,
                'total_amount': o.totalAmount.toInt(),
                'payment_method': o.paymentMethod,
                'payment_amount': o.paymentAmount.toInt(),
                'change_amount': o.changeAmount?.toInt(),
                'qris_proof_url': o.qrisProofUrl,
                'customer_name': o.customerName,
                'created_at': o.createdAt.toIso8601String(),
                'is_synced': o.isSynced,
              })
          .toList(),
      'order_items': orderItems
          .map((i) => {
                'id': i.id,
                'order_id': i.orderId,
                'product_id': i.productId,
                'product_name': i.productName,
                'quantity': i.quantity,
                'unit_price': i.unitPrice.toInt(),
                'subtotal': i.subtotal.toInt(),
              })
          .toList(),
    };

    return const JsonEncoder.withIndent('  ').convert(payload);
  }

  Future<Map<String, int>> importFromJson(
    AppDatabase db,
    String rawJson,
  ) async {
    final decoded = jsonDecode(rawJson);
    if (decoded is! Map<String, dynamic>) {
      throw const FormatException('Format JSON backup tidak valid.');
    }
    if (decoded['version'] != currentVersion) {
      throw const FormatException('Versi file backup tidak didukung.');
    }

    final categories = (decoded['categories'] as List<dynamic>? ?? const [])
        .map((e) => Map<String, dynamic>.from(e as Map))
        .toList();
    final products = (decoded['products'] as List<dynamic>? ?? const [])
        .map((e) => Map<String, dynamic>.from(e as Map))
        .toList();
    final shifts = (decoded['shifts'] as List<dynamic>? ?? const [])
        .map((e) => Map<String, dynamic>.from(e as Map))
        .toList();
    final orders = (decoded['orders'] as List<dynamic>? ?? const [])
        .map((e) => Map<String, dynamic>.from(e as Map))
        .toList();
    final orderItems = (decoded['order_items'] as List<dynamic>? ?? const [])
        .map((e) => Map<String, dynamic>.from(e as Map))
        .toList();

    await db.transaction(() async {
      await db.clearLocalSessionData();

      for (final c in categories) {
        await db.into(db.localCategories).insertOnConflictUpdate(
              LocalCategoriesCompanion.insert(
                id: c['id'] as String,
                name: c['name'] as String,
                updatedAt: Value(
                  c['updated_at'] != null
                      ? DateTime.tryParse(c['updated_at'] as String)
                      : null,
                ),
              ),
            );
      }

      for (final p in products) {
        await db.into(db.localProducts).insertOnConflictUpdate(
              LocalProductsCompanion.insert(
                id: p['id'] as String,
                name: p['name'] as String,
                barcode: Value(p['barcode'] as String?),
                sellingPrice: BigInt.from((p['selling_price'] as num).toInt()),
                categoryName: Value(p['category_name'] as String?),
                currentStock: Value((p['current_stock'] as num?)?.toInt() ?? 0),
                imageUrl: Value(p['image_url'] as String?),
                isActive: Value(p['is_active'] as bool? ?? true),
              ),
            );
      }

      for (final s in shifts) {
        await db.into(db.localShifts).insertOnConflictUpdate(
              LocalShiftsCompanion.insert(
                id: s['id'] as String,
                storeId: s['store_id'] as String,
                userId: s['user_id'] as String,
                cashierName: s['cashier_name'] as String,
                startCash: BigInt.from((s['start_cash'] as num).toInt()),
                actualCash: Value(
                  s['actual_cash'] != null
                      ? BigInt.from((s['actual_cash'] as num).toInt())
                      : null,
                ),
                status: Value((s['status'] as String?) ?? 'OPEN'),
                openedAt: DateTime.parse(s['opened_at'] as String),
                closedAt: Value(
                  s['closed_at'] != null
                      ? DateTime.tryParse(s['closed_at'] as String)
                      : null,
                ),
                isSynced: Value(s['is_synced'] as bool? ?? false),
              ),
            );
      }

      for (final o in orders) {
        await db.into(db.localOrders).insertOnConflictUpdate(
              LocalOrdersCompanion.insert(
                id: o['id'] as String,
                shiftId: o['shift_id'] as String,
                invoiceNumber: o['invoice_number'] as String,
                subtotal: Value(o['subtotal'] != null ? BigInt.from((o['subtotal'] as num).toInt()) : null),
                taxAmount: Value(BigInt.from((o['tax_amount'] as num?)?.toInt() ?? 0)),
                taxBreakdownJson: Value(o['tax_breakdown'] != null ? jsonEncode(o['tax_breakdown']) : null),
                totalAmount: BigInt.from((o['total_amount'] as num).toInt()),
                paymentMethod: o['payment_method'] as String,
                paymentAmount: BigInt.from((o['payment_amount'] as num).toInt()),
                changeAmount: Value(
                  o['change_amount'] != null
                      ? BigInt.from((o['change_amount'] as num).toInt())
                      : null,
                ),
                qrisProofUrl: Value(o['qris_proof_url'] as String?),
                customerName: Value(o['customer_name'] as String?),
                createdAt: DateTime.parse(o['created_at'] as String),
                isSynced: Value(o['is_synced'] as bool? ?? false),
              ),
            );
      }

      for (final i in orderItems) {
        await db.into(db.localOrderItems).insertOnConflictUpdate(
              LocalOrderItemsCompanion.insert(
                id: i['id'] as String,
                orderId: i['order_id'] as String,
                productId: i['product_id'] as String,
                productName: i['product_name'] as String,
                quantity: (i['quantity'] as num).toInt(),
                unitPrice: BigInt.from((i['unit_price'] as num).toInt()),
                subtotal: BigInt.from((i['subtotal'] as num).toInt()),
              ),
            );
      }
    });

    return {
      'categories': categories.length,
      'products': products.length,
      'shifts': shifts.length,
      'orders': orders.length,
    };
  }
}
