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
  LocalUserProfiles,
])
class AppDatabase extends _$AppDatabase {
  AppDatabase([QueryExecutor? e]) : super(e ?? _openConnection());

  @override
  int get schemaVersion => 7;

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
          if (from < 4) {
            await m.addColumn(localProducts, localProducts.imageUrl);
            await m.addColumn(localOrders, localOrders.customerName);
          }
          if (from < 5) {
            await m.createTable(localUserProfiles);
          }
          if (from < 6) {
            await m.addColumn(syncOutbox, syncOutbox.nextRetryAt);
          }
          if (from < 7) {
            await m.addColumn(localOrders, localOrders.subtotal);
            await m.addColumn(localOrders, localOrders.taxAmount);
            await m.addColumn(localOrders, localOrders.taxBreakdownJson);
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

  Future<void> upsertCategories(List<LocalCategory> categories) async {
    await batch((b) {
      b.insertAllOnConflictUpdate(localCategories, categories);
    });
  }

  Future<void> upsertProducts(List<LocalProduct> products) async {
    await batch((b) {
      b.insertAllOnConflictUpdate(localProducts, products);
    });
  }

  Future<LocalProduct?> findProductByBarcode(String barcode) {
    return (select(localProducts)
          ..where((tbl) => tbl.barcode.equals(barcode) & tbl.isActive.equals(true))
          ..limit(1))
        .getSingleOrNull();
  }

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

  Future<List<SyncOutboxData>> getPendingOutbox() {
    final now = DateTime.now();
    return (select(syncOutbox)
          ..where(
            (tbl) =>
                tbl.status.equals('PENDING') &
                (tbl.nextRetryAt.isNull() | tbl.nextRetryAt.isSmallerOrEqualValue(now)),
          )
          ..orderBy([(tbl) => OrderingTerm.asc(tbl.createdAt)]))
        .get();
  }

  Future<List<SyncOutboxData>> getUnsyncedOutbox() {
    return (select(syncOutbox)
          ..where((tbl) => tbl.status.equals('PENDING') | tbl.status.equals('REJECTED'))
          ..orderBy([(tbl) => OrderingTerm.asc(tbl.createdAt)]))
        .get();
  }

  Future<void> persistOutboxBackoff(List<int> ids) async {
    if (ids.isEmpty) return;
    await transaction(() async {
      final rows = await (select(syncOutbox)..where((tbl) => tbl.id.isIn(ids))).get();
      final now = DateTime.now();
      for (final row in rows) {
        final nextRetryCount = row.retryCount + 1;
        final exp = nextRetryCount.clamp(0, 8);
        final delaySeconds = (2 * (1 << exp)).clamp(2, 300);
        await (update(syncOutbox)..where((tbl) => tbl.id.equals(row.id))).write(
          SyncOutboxCompanion(
            retryCount: Value(nextRetryCount),
            nextRetryAt: Value(now.add(Duration(seconds: delaySeconds))),
          ),
        );
      }
    });
  }

  Future<int> deletePendingOutboxByRecord(String recordId, String recordType) {
    return (delete(syncOutbox)
          ..where(
            (tbl) =>
                tbl.recordId.equals(recordId) &
                tbl.recordType.equals(recordType) &
                tbl.status.equals('PENDING'),
          ))
        .go();
  }

  Future<List<SyncOutboxData>> getRejectedOutbox() {
    return (select(syncOutbox)
          ..where((tbl) => tbl.status.equals('REJECTED'))
          ..orderBy([(tbl) => OrderingTerm.asc(tbl.createdAt)]))
        .get();
  }

  Future<int> requeueRejectedOutbox() {
    return (update(syncOutbox)..where((tbl) => tbl.status.equals('REJECTED')))
        .write(const SyncOutboxCompanion(status: Value('PENDING'), nextRetryAt: Value(null)));
  }

  Future<int> removeOutboxRecord(String recordId) {
    return (delete(syncOutbox)..where((tbl) => tbl.recordId.equals(recordId))).go();
  }

  Future<int> removeOutboxRecordsByIds(List<int> ids) {
    if (ids.isEmpty) return Future.value(0);
    return (delete(syncOutbox)..where((tbl) => tbl.id.isIn(ids))).go();
  }

  Future<void> markOutboxRecordsRejected(List<int> ids) async {
    if (ids.isEmpty) return;
    await transaction(() async {
      final rows = await (select(syncOutbox)..where((tbl) => tbl.id.isIn(ids))).get();
      for (final row in rows) {
        await (update(syncOutbox)..where((tbl) => tbl.id.equals(row.id))).write(
          SyncOutboxCompanion(
            status: const Value('REJECTED'),
            retryCount: Value(row.retryCount + 1),
          ),
        );
      }
    });
  }

  Future<void> markOrderSynced(String orderId) {
    return (update(localOrders)..where((tbl) => tbl.id.equals(orderId)))
        .write(const LocalOrdersCompanion(isSynced: Value(true)));
  }

  Future<void> markShiftSynced(String shiftId) {
    return (update(localShifts)..where((tbl) => tbl.id.equals(shiftId)))
        .write(const LocalShiftsCompanion(isSynced: Value(true)));
  }

  Future<void> deductLocalStock(String productId, int quantity) async {
    await customUpdate(
      'UPDATE local_products SET current_stock = current_stock - ? WHERE id = ?',
      variables: [Variable.withInt(quantity), Variable.withString(productId)],
      updates: {localProducts},
    );
  }

  Future<LocalShift?> getActiveShift() {
    return (select(localShifts)
          ..where((tbl) => tbl.status.equals('OPEN'))
          ..orderBy([(tbl) => OrderingTerm.desc(tbl.openedAt)])
          ..limit(1))
        .getSingleOrNull();
  }

  Stream<List<LocalOrder>> watchOrders() {
    return (select(localOrders)..orderBy([(tbl) => OrderingTerm.desc(tbl.createdAt)])).watch();
  }

  Stream<List<LocalProduct>> watchLowStock(int threshold) {
    return (select(localProducts)
          ..where((tbl) => tbl.isActive.equals(true) & tbl.currentStock.isSmallerOrEqualValue(threshold))
          ..limit(10))
        .watch();
  }

  Future<void> clearLocalSessionData() async {
    await transaction(() async {
      await delete(syncOutbox).go();
      await delete(localOrderItems).go();
      await delete(localOrders).go();
      await delete(localShifts).go();
      await delete(localProducts).go();
      await delete(localCategories).go();
      await delete(localUserProfiles).go();
    });
  }

  Future<void> upsertUserProfile(LocalUserProfilesCompanion profile) async {
    await into(localUserProfiles).insertOnConflictUpdate(profile);
  }

  Future<void> syncStaffProfiles(List<Map<String, dynamic>> staff) async {
    for (final c in staff) {
      final id = (c['id'] as String?)?.trim() ?? '';
      final name = (c['name'] as String?)?.trim() ?? '';
      if (id.isEmpty || name.isEmpty) continue;
      final rawAvatar = (c['avatar_url'] as String?)?.trim();
      final serverAvatar = (rawAvatar != null && rawAvatar.isNotEmpty) ? rawAvatar : null;
      final existing = await getUserProfile(id);
      await into(localUserProfiles).insertOnConflictUpdate(
        LocalUserProfilesCompanion.insert(
          userId: id,
          name: name,
          email: Value(existing?.email),
          avatarUrl: Value(serverAvatar ?? existing?.avatarUrl),
          updatedAt: Value(DateTime.now()),
        ),
      );
    }
  }

  Future<LocalUserProfile?> getUserProfile(String userId) {
    return (select(localUserProfiles)..where((tbl) => tbl.userId.equals(userId))).getSingleOrNull();
  }

  Stream<LocalUserProfile?> watchUserProfile(String userId) {
    return (select(localUserProfiles)..where((tbl) => tbl.userId.equals(userId))).watchSingleOrNull();
  }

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

  Future<void> upsertLocalProduct({
    required String id,
    required String name,
    String? barcode,
    required int sellingPrice,
    String? categoryName,
    required int currentStock,
    String? imageUrl,
  }) async {
    final trimmedBarcode = (barcode ?? '').trim();
    final trimmedCategory = (categoryName ?? '').trim();
    final trimmedImage = (imageUrl ?? '').trim();
    await into(localProducts).insertOnConflictUpdate(
      LocalProductsCompanion.insert(
        id: id,
        name: name.trim(),
        barcode: Value(trimmedBarcode.isEmpty ? null : trimmedBarcode),
        sellingPrice: BigInt.from(sellingPrice),
        categoryName: Value(trimmedCategory.isEmpty ? null : trimmedCategory),
        currentStock: Value(currentStock < 0 ? 0 : currentStock),
        imageUrl: Value(trimmedImage.isEmpty ? null : trimmedImage),
        isActive: const Value(true),
      ),
    );
  }

  Future<void> deactivateLocalProduct(String productId) async {
    await (update(localProducts)..where((t) => t.id.equals(productId))).write(
      const LocalProductsCompanion(isActive: Value(false)),
    );
  }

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
