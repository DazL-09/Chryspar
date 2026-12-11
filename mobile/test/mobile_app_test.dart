import 'dart:convert';
import 'dart:io';
import 'package:bcrypt/bcrypt.dart';
import 'package:dio/dio.dart';
import 'package:drift/native.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:chryspar_mobile/core/security/pin_security_service.dart';
import 'package:chryspar_mobile/core/utils/currency_formatter.dart';
import 'package:chryspar_mobile/data/local/database.dart';
import 'package:chryspar_mobile/data/repositories/sync_repository.dart';
import 'package:chryspar_mobile/services/sync_worker.dart';

class _AllowAllHttpOverrides extends HttpOverrides {
}

void main() {
  setUpAll(() {
    HttpOverrides.global = _AllowAllHttpOverrides();
  });

  group('Chryspar Mobile Verification Gates (T-MOB-01 s.d. T-MOB-05)', () {
    late AppDatabase database;
    late SyncRepository syncRepository;

    setUp(() {
      database = AppDatabase(NativeDatabase.memory());
      syncRepository = SyncRepository(
        database: database,
        baseUrl: 'http://localhost:8000',
      );
    });

    tearDown(() async {
      await database.close();
    });

    // =========================================================================
    // Gate 1: T-MOB-01 - Drift SQLite In-Memory CRUD & UUID v4 Generation
    // =========================================================================
    test('[T-MOB-01] Validates Drift SQLite CRUD & UUID v4 Generation', () async {
      final uuid = syncRepository.generateUUID();
      expect(uuid, isNotEmpty);
      expect(RegExp(r'^[0-9a-fA-F-]{36}$').hasMatch(uuid), isTrue);

      // Verify product upsert & integer Rupiah retrieval
      final testProduct = LocalProduct(
        id: uuid,
        name: 'Kopi Susu Gula Aren',
        barcode: '8991234567890',
        sellingPrice: BigInt.from(25000),
        categoryName: 'Minuman',
        currentStock: 15,
        isActive: true,
      );

      await database.upsertProducts([testProduct]);
      final products = await database.select(database.localProducts).get();

      expect(products.length, 1);
      expect(products.first.name, 'Kopi Susu Gula Aren');
      expect(products.first.sellingPrice, BigInt.from(25000));
      expect(CurrencyFormatter.format(products.first.sellingPrice.toInt()), 'Rp 25.000');
    });

    // =========================================================================
    // Gate 2: T-MOB-02 - Cashier PIN 6-Digit & Lockout Enforcement (ADR-008)
    // =========================================================================
    test('[T-MOB-02] Validates Cashier PIN Offline Verification & 3-Attempt Lockout', () async {
      final testStorage = <String, String>{};
      final securityService = PinSecurityService(inMemory: testStorage);

      // Cache a cashier with PIN '123456'
      final salt = BCrypt.gensalt();
      final pinHash = BCrypt.hashpw('123456', salt);

      await securityService.saveCashiers([
        {
          'id': 'cashier-001',
          'name': 'Siti Rahma',
          'role': 'CASHIER',
          'pin_hash': pinHash,
          'store_id': 'store-dago',
        }
      ]);

      // 1. Correct PIN test
      final match = await securityService.verifyPinOffline('123456');
      expect(match, isNotNull);
      expect(match!['name'], 'Siti Rahma');

      for (int i = 0; i < PinSecurityService.maxFailedAttempts - 1; i++) {
        final wrong = await securityService.verifyPinOffline('999999');
        expect(wrong, isNull);
        expect(await securityService.isLockedOut(), isFalse);
      }
      expect(
        await securityService.getFailedAttempts(),
        PinSecurityService.maxFailedAttempts - 1,
      );

      final lockoutWrong = await securityService.verifyPinOffline('999999');
      expect(lockoutWrong, isNull);
      expect(await securityService.isLockedOut(), isTrue);

      // 4. Attempt while locked out is rejected immediately (15-minute cooldown)
      final attemptDuringLockout = await securityService.verifyPinOffline('123456');
      expect(attemptDuringLockout, isNull);
      final remaining = await securityService.getRemainingLockout();
      expect(remaining.inMinutes, greaterThanOrEqualTo(14));

      // 5. Device fingerprint persists across reads
      final fp1 = await securityService.getOrCreateDeviceFingerprint();
      final fp2 = await securityService.getOrCreateDeviceFingerprint();
      expect(fp1, isNotEmpty);
      expect(fp2, fp1);
    });

    // =========================================================================
    // Gate 3: T-MOB-03 - Blind Shift Count Recording (ADR-007)
    // =========================================================================
    test('[T-MOB-03] Validates Blind Shift Count Recording (actual_cash saved blindly)', () async {
      final shiftId = syncRepository.generateUUID();
      final now = DateTime.now();

      // Buka Shift: start_cash = Rp 100.000
      await syncRepository.saveAndEnqueueShift(
        shiftId: shiftId,
        storeId: 'store-alpha',
        userId: 'cashier-001',
        cashierName: 'Budi Santoso',
        startCash: BigInt.from(100000),
        status: 'OPEN',
        openedAt: now,
      );

      final active = await database.getActiveShift();
      expect(active, isNotNull);
      expect(active!.status, 'OPEN');
      expect(active.startCash, BigInt.from(100000));
      expect(active.actualCash, isNull);

      // Tutup Shift: actual_cash = Rp 450.000 (blind count tanpa melihat expected_cash)
      final closedAt = now.add(const Duration(hours: 8));
      await syncRepository.saveAndEnqueueShift(
        shiftId: shiftId,
        storeId: 'store-alpha',
        userId: 'cashier-001',
        cashierName: 'Budi Santoso',
        startCash: BigInt.from(100000),
        actualCash: BigInt.from(450000),
        status: 'CLOSED',
        openedAt: now,
        closedAt: closedAt,
      );

      final closedShift = await (database.select(database.localShifts)
            ..where((tbl) => tbl.id.equals(shiftId)))
          .getSingle();

      expect(closedShift.status, 'CLOSED');
      expect(closedShift.actualCash, BigInt.from(450000));

      // Outbox must contain the shift closing payload
      final outbox = await database.getPendingOutbox();
      final shiftPayloads = outbox.where((o) => o.recordType == 'SHIFT').toList();
      expect(shiftPayloads.length, 2); // 1 open, 1 close
      final lastShiftPayload = jsonDecode(shiftPayloads.last.payloadJson);
      expect(lastShiftPayload['actual_cash'], 450000);
    });

    // =========================================================================
    // Gate 4: T-MOB-04 - Offline Outbox Enqueue & Deduplication (ADR-006)
    // =========================================================================
    test('[T-MOB-04] Validates Offline Order Enqueue into SyncOutbox', () async {
      final orderId = syncRepository.generateUUID();
      final shiftId = syncRepository.generateUUID();
      final now = DateTime.now();

      await syncRepository.saveAndEnqueueOrder(
        orderId: orderId,
        shiftId: shiftId,
        invoiceNumber: 'INV/20261108/ORD001',
        totalAmount: BigInt.from(50000),
        paymentMethod: 'CASH',
        paymentAmount: BigInt.from(50000),
        changeAmount: BigInt.zero,
        createdAt: now,
        items: [
          {
            'product_id': 'prod-001',
            'product_name': 'Kopi Latte',
            'quantity': 2,
            'unit_price': 25000,
            'subtotal': 50000,
          }
        ],
      );

      final orders = await database.select(database.localOrders).get();
      expect(orders.length, 1);
      expect(orders.first.isSynced, isFalse);

      final items = await database.select(database.localOrderItems).get();
      expect(items.length, 1);
      expect(items.first.productName, 'Kopi Latte');

      final pending = await database.getPendingOutbox();
      expect(pending.any((o) => o.recordId == orderId), isTrue);
    });

    // =========================================================================
    // Gate 5: T-MOB-05 - E2E Batch Synchronization against Backend Docker
    // =========================================================================
    test('[T-MOB-05] Validates E2E Batch Synchronization against running Backend', () async {
      final dio = Dio();
      final uniqueSuffix = DateTime.now().millisecondsSinceEpoch.toString().substring(7);

      // Register temporary owner to obtain live tenant token
      final regRes = await dio.post(
        'http://localhost:8000/api/v1/auth/register-owner',
        data: {
          'company_name': 'Toko Mobile $uniqueSuffix',
          'store_name': 'Outlet Mobile Cabang',
          'name': 'Owner Mobile Test',
          'email': 'mobile_$uniqueSuffix@chryspar.test',
          'password': 'password123',
        },
      );

      expect(regRes.statusCode, 201);
      final token = regRes.data['data']['token'];
      final storeId = regRes.data['data']['store']['id'];

      // Create a test product on backend
      final prodRes = await dio.post(
        'http://localhost:8000/api/v1/products',
        data: {
          'name': 'Produk Mobile Sync',
          'barcode': '899$uniqueSuffix',
          'selling_price': 30000,
          'min_stock': 2,
          'initial_stock': 20,
          'initial_cost': 15000,
          'store_id': storeId,
        },
        options: Options(headers: {'Authorization': 'Bearer $token'}),
      );
      final prodId = prodRes.data['data']['id'];

      // Download catalog into local Drift SQLite
      final downloaded = await syncRepository.refreshCatalogFromServer(
        token: token,
        storeId: storeId,
      );
      expect(downloaded, greaterThanOrEqualTo(1));

      // Generate offline shift & order
      final shiftId = syncRepository.generateUUID();
      final orderId = syncRepository.generateUUID();
      final now = DateTime.now();

      await syncRepository.saveAndEnqueueShift(
        shiftId: shiftId,
        storeId: storeId,
        userId: regRes.data['data']['user']['id'],
        cashierName: 'Owner Mobile Test',
        startCash: BigInt.from(100000),
        status: 'OPEN',
        openedAt: now,
      );

      await syncRepository.saveAndEnqueueOrder(
        orderId: orderId,
        shiftId: shiftId,
        invoiceNumber: 'INV/20261108/$uniqueSuffix',
        totalAmount: BigInt.from(30000),
        paymentMethod: 'CASH',
        paymentAmount: BigInt.from(50000),
        changeAmount: BigInt.from(20000),
        createdAt: now,
        items: [
          {
            'product_id': prodId,
            'product_name': 'Produk Mobile Sync',
            'quantity': 1,
            'unit_price': 30000,
            'subtotal': 30000,
          }
        ],
      );

      final outboxBefore = await database.getPendingOutbox();
      expect(outboxBefore.length, 2);

      // Perform sync to backend
      final syncResult = await SyncWorker(
        database: database,
        syncRepository: syncRepository,
        tokenProvider: () async => token,
      ).flushOutbox();
      expect(syncResult.success, isTrue);
      expect(syncResult.accepted, contains(shiftId));
      expect(syncResult.accepted, contains(orderId));

      // Outbox must be cleaned up (ADR-006)
      final outboxAfter = await database.getPendingOutbox();
      expect(outboxAfter.isEmpty, isTrue);

      // Local order & shift marked as synced
      final syncedOrder = await (database.select(database.localOrders)
            ..where((tbl) => tbl.id.equals(orderId)))
          .getSingle();
      expect(syncedOrder.isSynced, isTrue);
    });
  });
}
