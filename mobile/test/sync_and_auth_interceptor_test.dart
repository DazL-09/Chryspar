import 'dart:convert';
import 'dart:typed_data';
import 'package:chryspar_mobile/core/network/auth_interceptor.dart';
import 'package:chryspar_mobile/core/security/pin_security_service.dart';
import 'package:chryspar_mobile/data/local/database.dart';
import 'package:chryspar_mobile/l10n/app_localizations.dart';
import 'package:chryspar_mobile/data/repositories/sync_repository.dart';
import 'package:chryspar_mobile/services/sync_worker.dart';
import 'package:chryspar_mobile/presentation/providers/app_providers.dart';
import 'package:chryspar_mobile/presentation/views/inventory_view.dart';
import 'package:chryspar_mobile/presentation/views/sync_status_sheet.dart';
import 'package:dio/dio.dart';
import 'package:drift/drift.dart' show Value;
import 'package:drift/native.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

class FakeHttpClientAdapter implements HttpClientAdapter {
  final ResponseBody Function(RequestOptions options) handler;

  FakeHttpClientAdapter(this.handler);

  @override
  void close({bool force = false}) {}

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    return handler(options);
  }
}

class FakeFirebaseUser implements User {
  final String tokenToReturn;
  int getIdTokenCalls = 0;

  FakeFirebaseUser(this.tokenToReturn);

  @override
  Future<String?> getIdToken([bool forceRefresh = false]) async {
    getIdTokenCalls++;
    return tokenToReturn;
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class FakeFirebaseAuth implements FirebaseAuth {
  final User? _user;

  FakeFirebaseAuth(this._user);

  @override
  User? get currentUser => _user;

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class SpyPinSecurityService extends PinSecurityService {
  int saveDeviceTokenCalls = 0;

  SpyPinSecurityService({super.inMemory});

  @override
  Future<void> saveDeviceToken(String token) async {
    saveDeviceTokenCalls++;
    await super.saveDeviceToken(token);
  }
}

void main() {
  test('syncChunk deletes synced OPEN shift by outbox id and preserves pending CLOSED shift with same recordId', () async {
    final db = AppDatabase(NativeDatabase.memory());
    final dio = Dio();
    dio.httpClientAdapter = FakeHttpClientAdapter((options) {
      return ResponseBody.fromString(
        jsonEncode({
          'success': true,
          'processed': 1,
          'accepted': ['shift-1'],
          'duplicate': [],
          'rejected': [],
        }),
        200,
        headers: {
          Headers.contentTypeHeader: [Headers.jsonContentType],
        },
      );
    });

    final repo = SyncRepository(database: db, client: dio, baseUrl: 'https://example.test');
    final openedAt = DateTime(2026, 12, 10, 8, 0, 0);

    await repo.saveAndEnqueueShift(
      shiftId: 'shift-1',
      storeId: 'store-1',
      userId: 'user-1',
      cashierName: 'Kasir A',
      startCash: BigInt.from(100000),
      status: 'OPEN',
      openedAt: openedAt,
    );

    final pendingBeforeClose = await db.getPendingOutbox();
    expect(pendingBeforeClose.length, 1);

    await repo.saveAndEnqueueShift(
      shiftId: 'shift-1',
      storeId: 'store-1',
      userId: 'user-1',
      cashierName: 'Kasir A',
      startCash: BigInt.from(100000),
      actualCash: BigInt.from(250000),
      status: 'CLOSED',
      openedAt: openedAt,
      closedAt: DateTime(2026, 12, 10, 17, 0, 0),
    );

    final allPending = await db.getPendingOutbox();
    expect(allPending.length, 2);

    final openChunk = [allPending.first];
    final result = await repo.syncChunk(chunk: openChunk, token: 'test-token');

    expect(result.success, isTrue);
    expect(result.accepted, ['shift-1']);

    final remainingPending = await db.getPendingOutbox();
    expect(remainingPending.length, 1);
    expect(remainingPending.first.id, allPending.last.id);
    expect(remainingPending.first.recordId, 'shift-1');
    final decodedRemaining = jsonDecode(remainingPending.first.payloadJson) as Map<String, dynamic>;
    expect(decodedRemaining['status'], 'CLOSED');

    await db.close();
  });

  test('syncChunk marks rejected records as REJECTED with incremented retryCount and excludes them from getPendingOutbox', () async {
    final db = AppDatabase(NativeDatabase.memory());
    final dio = Dio();
    dio.httpClientAdapter = FakeHttpClientAdapter((options) {
      return ResponseBody.fromString(
        jsonEncode({
          'success': true,
          'processed': 0,
          'accepted': [],
          'duplicate': [],
          'rejected': [
            {'id': 'order-bad', 'reason': 'Invalid product_id'},
          ],
        }),
        200,
        headers: {
          Headers.contentTypeHeader: [Headers.jsonContentType],
        },
      );
    });

    final repo = SyncRepository(database: db, client: dio, baseUrl: 'https://example.test');
    await repo.saveAndEnqueueOrder(
      orderId: 'order-bad',
      shiftId: 'shift-1',
      invoiceNumber: 'INV/001',
      totalAmount: BigInt.from(15000),
      paymentMethod: 'CASH',
      paymentAmount: BigInt.from(20000),
      changeAmount: BigInt.from(5000),
      createdAt: DateTime(2026, 12, 10, 9, 30, 0),
      items: [
        {
          'id': 'item-1',
          'product_id': 'prod-missing',
          'product_name': 'Kopi',
          'quantity': 1,
          'unit_price': 15000,
          'subtotal': 15000,
        },
      ],
    );

    final pendingBefore = await db.getPendingOutbox();
    expect(pendingBefore.length, 1);

    final result = await repo.syncChunk(chunk: pendingBefore, token: 'test-token');
    expect(result.success, isTrue);
    expect(result.rejected.length, 1);

    final pendingAfter = await db.getPendingOutbox();
    expect(pendingAfter, isEmpty);

    final allRows = await db.select(db.syncOutbox).get();
    expect(allRows.length, 1);
    expect(allRows.first.status, 'REJECTED');
    expect(allRows.first.retryCount, 1);

    await db.close();
  });

  test('saveAndEnqueueShift and saveAndEnqueueOrder serialize timestamps in UTC', () async {
    final db = AppDatabase(NativeDatabase.memory());
    final repo = SyncRepository(database: db, client: Dio(), baseUrl: 'https://example.test');

    final localOpened = DateTime(2026, 12, 10, 10, 0, 0);
    final localClosed = DateTime(2026, 12, 10, 18, 0, 0);
    await repo.saveAndEnqueueShift(
      shiftId: 'shift-utc',
      storeId: 'store-1',
      userId: 'user-1',
      cashierName: 'Kasir UTC',
      startCash: BigInt.from(50000),
      actualCash: BigInt.from(150000),
      status: 'CLOSED',
      openedAt: localOpened,
      closedAt: localClosed,
    );

    await repo.saveAndEnqueueOrder(
      orderId: 'order-utc',
      shiftId: 'shift-utc',
      invoiceNumber: 'INV/UTC/1',
      totalAmount: BigInt.from(10000),
      paymentMethod: 'CASH',
      paymentAmount: BigInt.from(10000),
      changeAmount: BigInt.zero,
      createdAt: localOpened,
      items: [
        {
          'id': 'item-utc',
          'product_id': 'prod-1',
          'product_name': 'Teh',
          'quantity': 1,
          'unit_price': 10000,
          'subtotal': 10000,
        },
      ],
    );

    final outbox = await db.getPendingOutbox();
    expect(outbox.length, 2);

    final shiftPayload = jsonDecode(outbox[0].payloadJson) as Map<String, dynamic>;
    expect((shiftPayload['opened_at'] as String).endsWith('Z'), isTrue);
    expect((shiftPayload['closed_at'] as String).endsWith('Z'), isTrue);

    final orderPayload = jsonDecode(outbox[1].payloadJson) as Map<String, dynamic>;
    expect((orderPayload['created_at_client'] as String).endsWith('Z'), isTrue);

    await db.close();
  });

  test('AuthInterceptor preserves explicit Authorization Bearer chrdev_ header without overwriting or saving token', () async {
    final dio = Dio(BaseOptions(baseUrl: 'https://example.test'));
    RequestOptions? capturedOptions;
    dio.httpClientAdapter = FakeHttpClientAdapter((options) {
      capturedOptions = options;
      return ResponseBody.fromString(
        '{"ok":true}',
        200,
        headers: {
          Headers.contentTypeHeader: [Headers.jsonContentType],
        },
      );
    });

    final spyPinService = SpyPinSecurityService(inMemory: {});
    final fakeUser = FakeFirebaseUser('firebase_id_token_should_not_be_used');
    final fakeAuth = FakeFirebaseAuth(fakeUser);

    dio.interceptors.add(
      AuthInterceptor(
        dio: dio,
        pinSecurityService: spyPinService,
        firebaseAuth: fakeAuth,
      ),
    );

    await dio.get(
      '/api/v1/sync/batch',
      options: Options(
        headers: {'Authorization': 'Bearer chrdev_device_token_123'},
      ),
    );

    expect(capturedOptions, isNotNull);
    expect(capturedOptions!.headers['Authorization'], 'Bearer chrdev_device_token_123');
    expect(capturedOptions!.headers['X-Device-Fingerprint'], isNotEmpty);
    expect(fakeUser.getIdTokenCalls, 0);
    expect(spyPinService.saveDeviceTokenCalls, 0);
    expect(await spyPinService.getDeviceToken(), isNull);
  });

  test('AuthInterceptor attaches Firebase ID token and saves it when Authorization header is absent', () async {
    final dio = Dio(BaseOptions(baseUrl: 'https://example.test'));
    RequestOptions? capturedOptions;
    dio.httpClientAdapter = FakeHttpClientAdapter((options) {
      capturedOptions = options;
      return ResponseBody.fromString(
        '{"ok":true}',
        200,
        headers: {
          Headers.contentTypeHeader: [Headers.jsonContentType],
        },
      );
    });

    final spyPinService = SpyPinSecurityService(inMemory: {});
    final fakeUser = FakeFirebaseUser('firebase_id_token_abc');
    final fakeAuth = FakeFirebaseAuth(fakeUser);

    dio.interceptors.add(
      AuthInterceptor(
        dio: dio,
        pinSecurityService: spyPinService,
        firebaseAuth: fakeAuth,
      ),
    );

    await dio.get('/api/v1/auth/me');

    expect(capturedOptions, isNotNull);
    expect(capturedOptions!.headers['Authorization'], 'Bearer firebase_id_token_abc');
    expect(fakeUser.getIdTokenCalls, 1);
    expect(spyPinService.saveDeviceTokenCalls, 1);
    expect(await spyPinService.getDeviceToken(), 'firebase_id_token_abc');
  });

  test('requeueOrphanedUnsyncedRecords re-enqueues unsynced order missing from outbox and marks synced on duplicate', () async {
    final db = AppDatabase(NativeDatabase.memory());
    final dio = Dio();
    dio.httpClientAdapter = FakeHttpClientAdapter(
      (_) => ResponseBody.fromString(
        jsonEncode({
          'success': true,
          'processed': 2,
          'accepted': [],
          'duplicate': ['shift-orphan', 'order-orphan'],
          'rejected': [],
        }),
        200,
        headers: {
          Headers.contentTypeHeader: [Headers.jsonContentType],
        },
      ),
    );
    final repo = SyncRepository(database: db, client: dio, baseUrl: 'https://example.test');

    await db.into(db.localShifts).insert(
          LocalShiftsCompanion.insert(
            id: 'shift-orphan',
            storeId: 'store-1',
            userId: 'user-1',
            cashierName: 'Kasir',
            startCash: BigInt.from(50000),
            status: const Value('OPEN'),
            openedAt: DateTime(2026, 12, 10, 8, 0),
            isSynced: const Value(false),
          ),
        );
    await db.into(db.localOrders).insert(
          LocalOrdersCompanion.insert(
            id: 'order-orphan',
            shiftId: 'shift-orphan',
            invoiceNumber: 'INV/ORPHAN/1',
            totalAmount: BigInt.from(15000),
            paymentMethod: 'CASH',
            paymentAmount: BigInt.from(15000),
            createdAt: DateTime(2026, 12, 10, 8, 5),
            isSynced: const Value(false),
          ),
        );
    await db.into(db.localOrderItems).insert(
          LocalOrderItemsCompanion.insert(
            id: 'item-orphan-1',
            orderId: 'order-orphan',
            productId: 'prod-1',
            productName: 'Kopi',
            quantity: 1,
            unitPrice: BigInt.from(15000),
            subtotal: BigInt.from(15000),
          ),
        );

    expect(await db.getPendingOutbox(), isEmpty);

    final result = await SyncWorker(
      database: db,
      syncRepository: repo,
      tokenProvider: () async => 'chrdev_test',
    ).flushOutbox();
    expect(result.success, isTrue);
    expect(result.duplicate, containsAll(['shift-orphan', 'order-orphan']));

    final orderRow = await (db.select(db.localOrders)..where((t) => t.id.equals('order-orphan'))).getSingle();
    final shiftRow = await (db.select(db.localShifts)..where((t) => t.id.equals('shift-orphan'))).getSingle();
    expect(orderRow.isSynced, isTrue);
    expect(shiftRow.isSynced, isTrue);
    expect(await db.getPendingOutbox(), isEmpty);

    await db.close();
  });

  test('getRejectedOutbox returns REJECTED rows and requeueRejectedOutbox resets them to PENDING', () async {
    final db = AppDatabase(NativeDatabase.memory());

    await db.into(db.syncOutbox).insert(
          SyncOutboxCompanion.insert(
            recordType: 'ORDER',
            recordId: 'order-rej-1',
            payloadJson: '{"id":"order-rej-1"}',
            createdAt: DateTime(2026, 12, 10, 10, 0),
            status: const Value('REJECTED'),
            retryCount: const Value(1),
          ),
        );
    await db.into(db.syncOutbox).insert(
          SyncOutboxCompanion.insert(
            recordType: 'SHIFT',
            recordId: 'shift-pend-1',
            payloadJson: '{"id":"shift-pend-1"}',
            createdAt: DateTime(2026, 12, 10, 10, 5),
            status: const Value('PENDING'),
          ),
        );

    final rejectedBefore = await db.getRejectedOutbox();
    expect(rejectedBefore.length, 1);
    expect(rejectedBefore.first.recordId, 'order-rej-1');
    expect((await db.getPendingOutbox()).length, 1);

    final updatedCount = await db.requeueRejectedOutbox();
    expect(updatedCount, 1);

    expect(await db.getRejectedOutbox(), isEmpty);
    final pendingAfter = await db.getPendingOutbox();
    expect(pendingAfter.length, 2);
    expect(pendingAfter.map((r) => r.recordId), containsAll(['order-rej-1', 'shift-pend-1']));

    await db.close();
  });

  testWidgets('SyncStatusSheet displays both Sinkronkan Sekarang and Sync Produk & Stok buttons', (tester) async {
    final db = AppDatabase(NativeDatabase.memory());
    final dio = Dio();
    dio.httpClientAdapter = FakeHttpClientAdapter((options) {
      return ResponseBody.fromString(
        jsonEncode({'success': true, 'data': []}),
        200,
        headers: {
          Headers.contentTypeHeader: [Headers.jsonContentType],
        },
      );
    });
    final repo = SyncRepository(database: db, client: dio, baseUrl: 'https://example.test');
    final pinSecurity = PinSecurityService(inMemory: {
      'chryspar_device_token': 'chrdev_test_token',
    });

    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          databaseProvider.overrideWithValue(db),
          syncRepositoryProvider.overrideWithValue(repo),
          pinSecurityProvider.overrideWithValue(pinSecurity),
          initialStoreInfoProvider.overrideWithValue({
            'id': 'store-1',
            'name': 'Outlet Test',
            'company_name': 'Chryspar',
          }),
          initialAppModeProvider.overrideWithValue(PinSecurityService.modeTeam),
        ],
        child: const MaterialApp(
          locale: Locale('id'),
          supportedLocales: AppLocalizations.supportedLocales,
          localizationsDelegates: AppLocalizations.localizationsDelegates,
          home: Scaffold(body: SyncStatusSheet()),
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Sinkronkan Sekarang'), findsOneWidget);
    expect(find.text('Sync Produk & Stok'), findsOneWidget);

    await tester.tap(find.text('Sync Produk & Stok'));
    await tester.pumpAndSettle();

    expect(find.textContaining('Sinkronisasi katalog berhasil!'), findsOneWidget);

    await tester.pumpWidget(const SizedBox());
    await tester.pump(const Duration(milliseconds: 10));
    await db.close();
  });

  testWidgets('InventoryView in Team mode includes RefreshIndicator', (tester) async {
    final db = AppDatabase(NativeDatabase.memory());
    final pinSecurity = PinSecurityService(inMemory: {});

    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          databaseProvider.overrideWithValue(db),
          pinSecurityProvider.overrideWithValue(pinSecurity),
          initialStoreInfoProvider.overrideWithValue({
            'id': 'store-1',
            'name': 'Outlet Team',
            'company_name': 'Chryspar',
          }),
          initialAppModeProvider.overrideWithValue(PinSecurityService.modeTeam),
        ],
        child: const MaterialApp(
          locale: Locale('id'),
          supportedLocales: AppLocalizations.supportedLocales,
          localizationsDelegates: AppLocalizations.localizationsDelegates,
          home: Scaffold(body: InventoryView()),
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.byType(RefreshIndicator), findsOneWidget);

    await tester.pumpWidget(const SizedBox());
    await tester.pump(const Duration(milliseconds: 10));
    await db.close();
  });

  test('saveAndEnqueueOrder includes cashier_id in sync_outbox payloadJson when provided', () async {
    final db = AppDatabase(NativeDatabase.memory());
    final repo = SyncRepository(database: db, baseUrl: 'https://example.test');

    await repo.saveAndEnqueueOrder(
      orderId: 'order-cashier-1',
      shiftId: 'shift-1',
      invoiceNumber: 'INV/002',
      totalAmount: BigInt.from(25000),
      paymentMethod: 'CASH',
      paymentAmount: BigInt.from(30000),
      changeAmount: BigInt.from(5000),
      cashierId: 'cashier-42',
      createdAt: DateTime(2026, 12, 10, 10, 0, 0),
      items: [
        {
          'id': 'item-1',
          'product_id': 'prod-1',
          'product_name': 'Teh',
          'quantity': 1,
          'unit_price': 25000,
          'subtotal': 25000,
        },
      ],
    );

    final pending = await db.getPendingOutbox();
    expect(pending.length, 1);
    final decoded = jsonDecode(pending.first.payloadJson) as Map<String, dynamic>;
    expect(decoded['cashier_id'], 'cashier-42');

    await db.close();
  });

  test('refreshCatalogFromServer retries transient 500s then succeeds and skips bad-price product', () async {
    final db = AppDatabase(NativeDatabase.memory());
    var productAttempts = 0;
    final dio = Dio();
    dio.httpClientAdapter = FakeHttpClientAdapter((options) {
      final headers = {
        Headers.contentTypeHeader: [Headers.jsonContentType],
      };
      if (options.path.contains('/categories')) {
        return ResponseBody.fromString(
          jsonEncode({'success': true, 'data': []}),
          200,
          headers: headers,
        );
      }
      productAttempts++;
      if (productAttempts < 3) {
        return ResponseBody.fromString(
          jsonEncode({'success': false, 'message': 'Gagal mengambil data produk'}),
          500,
          headers: headers,
        );
      }
      return ResponseBody.fromString(
        jsonEncode({
          'success': true,
          'data': [
            {
              'id': 'prod-1',
              'name': 'Kopi',
              'barcode': '8991',
              'selling_price': 15000,
              'category_name': 'Minuman',
              'current_stock': 12,
              'image_url': null,
              'is_active': true,
            },
            {
              'id': 'prod-bad',
              'name': 'Rusak',
              'barcode': '8992',
              'selling_price': 'bukan-angka',
              'category_name': 'Minuman',
              'current_stock': 1,
              'image_url': null,
              'is_active': true,
            },
          ],
        }),
        200,
        headers: headers,
      );
    });

    final repo = SyncRepository(database: db, client: dio, baseUrl: 'https://example.test');
    final downloaded = await repo.refreshCatalogFromServer(token: 'token-1', storeId: 'store-1');

    expect(downloaded, 1);
    expect(productAttempts, 3);
    final products = await db.select(db.localProducts).get();
    expect(products.single.id, 'prod-1');
    expect(products.single.sellingPrice, BigInt.from(15000));

    await db.close();
  });
}
