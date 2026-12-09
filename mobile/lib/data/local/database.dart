import 'dart:io';
import 'package:drift/drift.dart';
import 'package:drift/native.dart';
import 'package:path_provider/path_provider.dart';
import 'package:path/path.dart' as p;

import 'tables.dart';

part 'database.g.dart';

@DriftDatabase(tables: [
  LocalCategories,
  LocalProducts,
  LocalShifts,
  LocalOrders,
  LocalOrderItems,
  SyncOutbox,
])
class AppDatabase extends _$AppDatabase {
  AppDatabase([QueryExecutor? e]) : super(e ?? _openConnection());

  @override
  int get schemaVersion => 3;

  @override
  MigrationStrategy get migration => MigrationStrategy(
        onCreate: (Migrator m) async {
          await m.createAll();
        },
        onUpgrade: (Migrator m, int from, int to) async {
          if (from < 2) {
            await m.createTable(localCategories);
          }
          if (from < 3) {
            await m.addColumn(localOrders, localOrders.qrisProofUrl);
          }
        },
      );

  static LazyDatabase _openConnection() {
    return LazyDatabase(() async {
      final dbFolder = await getApplicationDocumentsDirectory();
      final file = File(p.join(dbFolder.path, 'chryspar_local.sqlite'));
      return NativeDatabase.createInBackground(file);
    });
  }

  // --- Convenience Helpers ---

  /// Insert or replace categories from server sync
  Future<void> upsertCategories(List<LocalCategory> categories) async {
    await batch((b) {
      b.insertAllOnConflictUpdate(localCategories, categories);
    });
  }

  /// Insert or replace products from server sync
  Future<void> upsertProducts(List<LocalProduct> products) async {
    await batch((b) {
      b.insertAllOnConflictUpdate(localProducts, products);
    });
  }

  /// Find active product by exact barcode for camera scanner
  Future<LocalProduct?> findProductByBarcode(String barcode) {
    return (select(localProducts)
          ..where((tbl) => tbl.barcode.equals(barcode) & tbl.isActive.equals(true))
          ..limit(1))
        .getSingleOrNull();
  }

  /// Offline search by name or barcode, optionally filtered by categoryName
  Future<List<LocalProduct>> searchProducts({String query = '', String? categoryName}) {
    return (select(localProducts)
          ..where((tbl) {
            Expression<bool> cond = tbl.isActive.equals(true);
            if (categoryName != null && categoryName.isNotEmpty) {
              cond = cond & tbl.categoryName.equals(categoryName);
            }
            final q = query.trim().toLowerCase();
            if (q.isNotEmpty) {
              cond = cond &
                  (tbl.name.lower().contains(q) | tbl.barcode.lower().contains(q));
            }
            return cond;
          })
          ..orderBy([(tbl) => OrderingTerm.asc(tbl.name)]))
        .get();
  }

  /// Get pending outbox records
  Future<List<SyncOutboxData>> getPendingOutbox() {
    return (select(syncOutbox)
          ..where((tbl) => tbl.status.equals('PENDING'))
          ..orderBy([(tbl) => OrderingTerm.asc(tbl.createdAt)]))
        .get();
  }

  /// Delete outbox record after accepted/duplicate from server
  Future<int> removeOutboxRecord(String recordId) {
    return (delete(syncOutbox)..where((tbl) => tbl.recordId.equals(recordId))).go();
  }

  /// Mark order as synced
  Future<void> markOrderSynced(String orderId) {
    return (update(localOrders)..where((tbl) => tbl.id.equals(orderId)))
        .write(const LocalOrdersCompanion(isSynced: Value(true)));
  }

  /// Mark shift as synced
  Future<void> markShiftSynced(String shiftId) {
    return (update(localShifts)..where((tbl) => tbl.id.equals(shiftId)))
        .write(const LocalShiftsCompanion(isSynced: Value(true)));
  }

  /// Deduct local product stock after offline checkout (FR-POS-03)
  Future<void> deductLocalStock(String productId, int quantity) async {
    await customUpdate(
      'UPDATE local_products SET current_stock = current_stock - ? WHERE id = ?',
      variables: [Variable.withInt(quantity), Variable.withString(productId)],
      updates: {localProducts},
    );
  }

  /// Get currently active open shift
  Future<LocalShift?> getActiveShift() {
    return (select(localShifts)
          ..where((tbl) => tbl.status.equals('OPEN'))
          ..orderBy([(tbl) => OrderingTerm.desc(tbl.openedAt)])
          ..limit(1))
        .getSingleOrNull();
  }

  /// All local orders, newest first (Home and History dashboards).
  Stream<List<LocalOrder>> watchOrders() {
    return (select(localOrders)..orderBy([(tbl) => OrderingTerm.desc(tbl.createdAt)])).watch();
  }

  /// Active products at or below [threshold] units.
  Stream<List<LocalProduct>> watchLowStock(int threshold) {
    return (select(localProducts)
          ..where((tbl) => tbl.isActive.equals(true) & tbl.currentStock.isSmallerOrEqualValue(threshold))
          ..limit(10))
        .watch();
  }

  /// Clear local POS cache and sync outbox on logout or tenant switch
  Future<void> clearLocalSessionData() async {
    await transaction(() async {
      await delete(syncOutbox).go();
      await delete(localOrderItems).go();
      await delete(localOrders).go();
      await delete(localShifts).go();
      await delete(localProducts).go();
      await delete(localCategories).go();
    });
  }

  /// Solo UMKM local category upsert (ADR-0004).
  Future<void> upsertLocalCategory({
    required String id,
    required String name,
  }) async {
    await into(localCategories).insertOnConflictUpdate(
      LocalCategoriesCompanion.insert(
        id: id,
        name: name.trim(),
        updatedAt: Value(DateTime.now()),
      ),
    );
  }

  /// Solo UMKM local product create/update (ADR-0004).
  Future<void> upsertLocalProduct({
    required String id,
    required String name,
    String? barcode,
    required int sellingPrice,
    String? categoryName,
    required int currentStock,
  }) async {
    final trimmedBarcode = (barcode ?? '').trim();
    final trimmedCategory = (categoryName ?? '').trim();
    await into(localProducts).insertOnConflictUpdate(
      LocalProductsCompanion.insert(
        id: id,
        name: name.trim(),
        barcode: Value(trimmedBarcode.isEmpty ? null : trimmedBarcode),
        sellingPrice: BigInt.from(sellingPrice),
        categoryName: Value(trimmedCategory.isEmpty ? null : trimmedCategory),
        currentStock: Value(currentStock < 0 ? 0 : currentStock),
        isActive: const Value(true),
      ),
    );
  }

  /// Soft-delete a local product in Solo UMKM mode.
  Future<void> deactivateLocalProduct(String productId) async {
    await (update(localProducts)..where((t) => t.id.equals(productId))).write(
      const LocalProductsCompanion(isActive: Value(false)),
    );
  }

  /// Adjust local stock atomically in Solo UMKM mode.
  Future<void> adjustLocalStock({
    required String productId,
    required int delta,
  }) async {
    await transaction(() async {
      final product = await (select(localProducts)
            ..where((t) => t.id.equals(productId)))
          .getSingleOrNull();
      if (product == null) return;
      final next = product.currentStock + delta;
      await (update(localProducts)..where((t) => t.id.equals(productId))).write(
        LocalProductsCompanion(currentStock: Value(next < 0 ? 0 : next)),
      );
    });
  }
}
