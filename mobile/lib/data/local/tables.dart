import 'package:drift/drift.dart';

/// Product Categories Table (Delta Sync)
class LocalCategories extends Table {
  TextColumn get id => text()();
  TextColumn get name => text()();
  DateTimeColumn get updatedAt => dateTime().nullable()();

  @override
  Set<Column> get primaryKey => {id};
}

/// Single-SKU Local Products Table (ADR-009)
class LocalProducts extends Table {
  TextColumn get id => text()();
  TextColumn get name => text()();
  TextColumn get barcode => text().nullable()();
  Int64Column get sellingPrice => int64()();
  TextColumn get categoryName => text().nullable()();
  IntColumn get currentStock => integer().withDefault(const Constant(0))();
  BoolColumn get isActive => boolean().withDefault(const Constant(true))();

  @override
  Set<Column> get primaryKey => {id};
}

/// Blind Shift Reconciliation Table (ADR-007)
class LocalShifts extends Table {
  TextColumn get id => text()();
  TextColumn get storeId => text()();
  TextColumn get userId => text()();
  TextColumn get cashierName => text()();
  Int64Column get startCash => int64()();
  Int64Column get actualCash => int64().nullable()();
  TextColumn get status => text().withDefault(const Constant('OPEN'))();
  DateTimeColumn get openedAt => dateTime()();
  DateTimeColumn get closedAt => dateTime().nullable()();
  BoolColumn get isSynced => boolean().withDefault(const Constant(false))();

  @override
  Set<Column> get primaryKey => {id};
}

/// Offline Orders Table (ADR-004 & ADR-005: BigInt Integer Rupiah)
class LocalOrders extends Table {
  TextColumn get id => text()();
  TextColumn get shiftId => text()();
  TextColumn get invoiceNumber => text()();
  Int64Column get totalAmount => int64()();
  TextColumn get paymentMethod => text()(); // CASH or QRIS
  Int64Column get paymentAmount => int64()();
  Int64Column get changeAmount => int64().nullable()();
  TextColumn get qrisProofUrl => text().nullable()();
  DateTimeColumn get createdAt => dateTime()();
  BoolColumn get isSynced => boolean().withDefault(const Constant(false))();

  @override
  Set<Column> get primaryKey => {id};
}

/// Order Items Breakdown Table
class LocalOrderItems extends Table {
  TextColumn get id => text()();
  TextColumn get orderId => text().references(LocalOrders, #id)();
  TextColumn get productId => text()();
  TextColumn get productName => text()();
  IntColumn get quantity => integer()();
  Int64Column get unitPrice => int64()();
  Int64Column get subtotal => int64()();

  @override
  Set<Column> get primaryKey => {id};
}

/// Idempotent Sync Outbox Queue (ADR-006)
class SyncOutbox extends Table {
  IntColumn get id => integer().autoIncrement()();
  TextColumn get recordId => text()();
  TextColumn get recordType => text()(); // SHIFT or ORDER
  TextColumn get payloadJson => text()();
  TextColumn get status => text().withDefault(const Constant('PENDING'))();
  IntColumn get retryCount => integer().withDefault(const Constant(0))();
  DateTimeColumn get createdAt => dateTime()();
}
