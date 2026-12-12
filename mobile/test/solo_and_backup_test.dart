import 'package:chryspar_mobile/core/security/argon2id.dart';
import 'package:chryspar_mobile/core/security/biometric_auth_service.dart';
import 'package:chryspar_mobile/core/security/pin_security_service.dart';
import 'package:chryspar_mobile/data/local/database.dart';
import 'package:chryspar_mobile/data/repositories/sync_repository.dart';
import 'package:chryspar_mobile/l10n/app_localizations.dart';
import 'package:chryspar_mobile/presentation/providers/app_providers.dart';
import 'package:chryspar_mobile/presentation/views/account_view.dart';
import 'package:chryspar_mobile/presentation/views/inventory_view.dart';
import 'package:chryspar_mobile/presentation/views/pin_lock_view.dart';
import 'package:chryspar_mobile/presentation/views/pos_shell.dart';
import 'package:chryspar_mobile/presentation/views/setup_mode_view.dart';
import 'package:chryspar_mobile/presentation/views/solo_setup_view.dart';
import 'package:chryspar_mobile/services/json_backup_service.dart';
import 'package:drift/native.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

class _FakeBiometricAuthService extends BiometricAuthService {
  _FakeBiometricAuthService({required this.available, required this.succeeds});

  final bool available;
  final bool succeeds;

  @override
  Future<bool> isBiometricAvailable() async => available;

  @override
  Future<bool> authenticate({required String localizedReason}) async =>
      succeeds;
}

void main() {
  test('verifyArgon2idPhc matches backend @noble/hashes argon2id PHC hash', () {
    const phc =
        r'$argon2id$v=19$m=19456,t=2,p=1$MDEyMzQ1Njc4OWFiY2RlZg$f3d12C0EQIKpnZYH5jzcMOPeUh0nbjDEC5U1ah89jX0';
    expect(verifyArgon2idPhc('123456', phc), isTrue);
    expect(verifyArgon2idPhc('654321', phc), isFalse);
  });

  test('PinSecurityService verifies PIN repeatedly and respects pin_hash changes', () async {
    final security = PinSecurityService(inMemory: <String, String>{});
    await security.saveAppMode(PinSecurityService.modeTeam);
    await security.saveCashiers([
      {
        'id': 'user-1',
        'name': 'Kasir',
        'role': 'CASHIER',
        'pin_hash': security.hashPin('123456'),
        'failed_attempts': 0,
        'cooldown_count': 0,
        'locked_until': null,
        'is_banned': false,
      },
    ]);

    final first = await security.verifyPinOffline(
      '123456',
      cashierId: 'user-1',
    );
    expect(first?['id'], 'user-1');
    final cached = await security.verifyPinOffline(
      '123456',
      cashierId: 'user-1',
    );
    expect(cached?['id'], 'user-1');
    final wrongPin = await security.verifyPinOffline(
      '000000',
      cashierId: 'user-1',
    );
    expect(wrongPin, isNull);

    await security.saveCashiers([
      {
        'id': 'user-1',
        'name': 'Kasir',
        'role': 'CASHIER',
        'pin_hash': security.hashPin('999999'),
        'failed_attempts': 0,
        'cooldown_count': 0,
        'locked_until': null,
        'is_banned': false,
      },
    ]);
    final oldPinAfterReset = await security.verifyPinOffline(
      '123456',
      cashierId: 'user-1',
    );
    expect(oldPinAfterReset, isNull);
    final newPin = await security.verifyPinOffline(
      '999999',
      cashierId: 'user-1',
    );
    expect(newPin?['id'], 'user-1');
  });

  test('PinSecurityService.setupSoloStore stores mode, store info, and verifies PIN offline', () async {
    final security = PinSecurityService(inMemory: <String, String>{});

    await security.setupSoloStore(
      storeName: 'Warung Maju',
      ownerName: 'Budi',
      pin: '123456',
    );

    expect(await security.getAppMode(), PinSecurityService.modeSolo);
    final info = await security.getStoreInfo();
    expect(info?['name'], 'Warung Maju');

    final matched = await security.verifyPinOffline('123456');
    expect(matched, isNotNull);
    expect(matched?['name'], 'Budi');
    expect(matched?['role'], 'OWNER');

    final wrong = await security.verifyPinOffline('000000');
    expect(wrong, isNull);
  });

  test('AppDatabase local product CRUD & JsonBackupService export/import round-trip', () async {
    final db = AppDatabase(NativeDatabase.memory());
    addTearDown(db.close);

    await db.upsertLocalCategory(id: 'cat-kopi', name: 'Kopi');
    await db.upsertLocalProduct(
      id: 'prod-1',
      name: 'Kopi Susu',
      barcode: '899123456',
      sellingPrice: 18000,
      categoryName: 'Kopi',
      currentStock: 10,
    );
    await db.adjustLocalStock(productId: 'prod-1', delta: 5);

    final backup = JsonBackupService();
    final jsonStr = await backup.exportToJson(
      db,
      storeInfo: {'id': 'solo-store', 'name': 'Warung Maju'},
    );

    // Wipe and restore into a fresh in-memory DB
    final restoredDb = AppDatabase(NativeDatabase.memory());
    addTearDown(restoredDb.close);

    final counts = await backup.importFromJson(restoredDb, jsonStr);
    expect(counts['categories'], 1);
    expect(counts['products'], 1);

    final products = await restoredDb.select(restoredDb.localProducts).get();
    expect(products.length, 1);
    expect(products.first.name, 'Kopi Susu');
    expect(products.first.sellingPrice, BigInt.from(18000));
    expect(products.first.currentStock, 15);
  });

  test('JsonBackupService rejects unsupported version', () async {
    final db = AppDatabase(NativeDatabase.memory());
    addTearDown(db.close);

    expect(
      () => JsonBackupService().importFromJson(db, '{"version": 99}'),
      throwsA(isA<FormatException>()),
    );
  });

  testWidgets(
    'SetupModeView navigates to SoloSetupView and configures local store',
    (tester) async {
      final db = AppDatabase(NativeDatabase.memory());
      final security = PinSecurityService(inMemory: <String, String>{});

      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            databaseProvider.overrideWithValue(db),
            pinSecurityProvider.overrideWithValue(security),
            initialStoreInfoProvider.overrideWithValue(null),
            initialAppModeProvider.overrideWithValue(null),
          ],
          child: const MaterialApp(
            locale: Locale('id'),
            supportedLocales: AppLocalizations.supportedLocales,
            localizationsDelegates: AppLocalizations.localizationsDelegates,
            home: SetupModeView(),
          ),
        ),
      );

      expect(find.text('Solo UMKM'), findsOneWidget);
      expect(find.text('Gabung ke Dashboard Pusat'), findsOneWidget);

      await tester.tap(find.text('Solo UMKM'));
      await tester.pumpAndSettle();

      expect(find.byType(SoloSetupView), findsOneWidget);

      await tester.enterText(
        find.widgetWithText(TextField, 'Contoh: Kopi Senja'),
        'Toko Berkah',
      );
      await tester.enterText(
        find.widgetWithText(TextField, 'Contoh: Budi Santoso'),
        'Sari',
      );
      final nextBtn = find.text('Lanjut Buat PIN');
      await tester.ensureVisible(nextBtn);
      await tester.tap(nextBtn);
      await tester.pumpAndSettle();

      await tester.enterText(find.byKey(const Key('soloPinField')), '654321');
      await tester.enterText(
        find.byKey(const Key('soloConfirmPinField')),
        '654321',
      );
      final submitBtn = find.text('Selesai & Masuk POS');
      await tester.ensureVisible(submitBtn);
      await tester.tap(submitBtn);
      await tester.runAsync(() async {
        await Future<void>.delayed(const Duration(seconds: 3));
      });
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 400));

      expect(find.byType(PosShell), findsOneWidget);
      expect(await security.getAppMode(), PinSecurityService.modeSolo);

      await tester.pumpWidget(const SizedBox());
      await tester.pump(const Duration(milliseconds: 50));
      await db.close();
    },
  );

  test(
    'SyncRepository with enqueueSync: false skips syncOutbox for Solo Mode',
    () async {
      final db = AppDatabase(NativeDatabase.memory());
      addTearDown(db.close);
      final repo = SyncRepository(database: db);

      await repo.saveAndEnqueueShift(
        shiftId: 'shift-solo-1',
        storeId: 'solo-store',
        userId: 'solo-owner',
        cashierName: 'Owner',
        startCash: BigInt.from(100000),
        status: 'OPEN',
        openedAt: DateTime.now(),
        enqueueSync: false,
      );

      await repo.saveAndEnqueueOrder(
        orderId: 'order-solo-1',
        shiftId: 'shift-solo-1',
        invoiceNumber: 'INV/SOLO/001',
        totalAmount: BigInt.from(25000),
        paymentMethod: 'CASH',
        paymentAmount: BigInt.from(25000),
        changeAmount: BigInt.zero,
        createdAt: DateTime.now(),
        items: const [],
        enqueueSync: false,
      );

      final outbox = await db.getPendingOutbox();
      expect(outbox, isEmpty);
    },
  );

  testWidgets(
    'AccountView in Solo Mode hides Log Out and confirms Hapus Seluruh Data',
    (tester) async {
      final db = AppDatabase(NativeDatabase.memory());
      final security = PinSecurityService(inMemory: <String, String>{});
      await tester.runAsync(
        () => security.setupSoloStore(
          storeName: 'Toko Berkah',
          ownerName: 'Sari',
          pin: '123456',
        ),
      );
      final info = await security.getStoreInfo();

      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            databaseProvider.overrideWithValue(db),
            pinSecurityProvider.overrideWithValue(security),
            initialStoreInfoProvider.overrideWithValue(info),
            initialAppModeProvider.overrideWithValue(
              PinSecurityService.modeSolo,
            ),
          ],
          child: const MaterialApp(
            locale: Locale('id'),
            supportedLocales: AppLocalizations.supportedLocales,
            localizationsDelegates: AppLocalizations.localizationsDelegates,
            home: AccountView(),
          ),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.text('Log Out'), findsNothing);
      expect(find.text('Hapus Seluruh Data'), findsOneWidget);

      await tester.ensureVisible(find.text('Hapus Seluruh Data'));
      await tester.tap(find.text('Hapus Seluruh Data'));
      await tester.pumpAndSettle();

      expect(find.text('Ganti Mode Setup?'), findsOneWidget);
      await tester.tap(find.text('Batal'));
      await tester.pumpAndSettle();

      expect(await security.getAppMode(), PinSecurityService.modeSolo);
      await tester.pumpWidget(const SizedBox());
      await tester.pump(const Duration(milliseconds: 10));
      await db.close();
    },
  );

  test('PinSecurityService in Solo Mode triggers cooldown without permanent ban after 9 failures', () async {
    final security = PinSecurityService(inMemory: <String, String>{});
    await security.setupSoloStore(
      storeName: 'Warung Maju',
      ownerName: 'Budi',
      pin: '123456',
    );

    for (var cycle = 0; cycle < 3; cycle++) {
      for (var attempt = 0; attempt < 3; attempt++) {
        await security.registerFailedAttempt(
          cashierId: 'solo-owner',
          allowPermanentBan: false,
        );
      }
    }

    expect(await security.isBanned(cashierId: 'solo-owner'), isFalse);
    expect(await security.isLockedOut(cashierId: 'solo-owner'), isTrue);
  });

  testWidgets(
    'PinLockView Solo Mode resets PIN via biometric without wiping store',
    (tester) async {
      final security = PinSecurityService(inMemory: <String, String>{});
      await tester.runAsync(
        () => security.setupSoloStore(
          storeName: 'Warung Maju',
          ownerName: 'Budi',
          pin: '123456',
        ),
      );
      final info = await security.getStoreInfo();

      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            pinSecurityProvider.overrideWithValue(security),
            biometricAuthProvider.overrideWithValue(
              _FakeBiometricAuthService(available: true, succeeds: true),
            ),
            initialStoreInfoProvider.overrideWithValue(info),
            initialAppModeProvider.overrideWithValue(
              PinSecurityService.modeSolo,
            ),
          ],
          child: const MaterialApp(
            locale: Locale('id'),
            supportedLocales: AppLocalizations.supportedLocales,
            localizationsDelegates: AppLocalizations.localizationsDelegates,
            home: PinLockView(),
          ),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.text('Forgot Your Pin ? Contact Manager'), findsNothing);
      expect(find.text('Lupa PIN? Reset PIN'), findsOneWidget);

      await tester.ensureVisible(find.text('Lupa PIN? Reset PIN'));
      await tester.tap(find.text('Lupa PIN? Reset PIN'));
      await tester.pumpAndSettle();

      expect(find.text('Atur PIN Baru'), findsOneWidget);
      await tester.enterText(
        find.widgetWithText(TextField, 'PIN Baru 6-Digit'),
        '654321',
      );
      await tester.enterText(
        find.widgetWithText(TextField, 'Konfirmasi PIN Baru'),
        '654321',
      );
      await tester.tap(find.widgetWithText(ElevatedButton, 'Simpan PIN'));
      await tester.runAsync(() async {
        await Future<void>.delayed(const Duration(seconds: 3));
      });
      await tester.pumpAndSettle();

      final matched = await tester.runAsync(
        () => security.verifyPinOffline('654321'),
      );
      expect(matched, isNotNull);
    },
  );

  testWidgets(
    'PinLockView Solo Mode falls back to wipe dialog when biometric unavailable',
    (tester) async {
      final security = PinSecurityService(inMemory: <String, String>{});
      await tester.runAsync(
        () => security.setupSoloStore(
          storeName: 'Warung Maju',
          ownerName: 'Budi',
          pin: '123456',
        ),
      );
      final info = await security.getStoreInfo();

      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            pinSecurityProvider.overrideWithValue(security),
            biometricAuthProvider.overrideWithValue(
              _FakeBiometricAuthService(available: false, succeeds: false),
            ),
            initialStoreInfoProvider.overrideWithValue(info),
            initialAppModeProvider.overrideWithValue(
              PinSecurityService.modeSolo,
            ),
          ],
          child: const MaterialApp(
            locale: Locale('id'),
            supportedLocales: AppLocalizations.supportedLocales,
            localizationsDelegates: AppLocalizations.localizationsDelegates,
            home: PinLockView(),
          ),
        ),
      );
      await tester.pumpAndSettle();

      await tester.ensureVisible(find.text('Lupa PIN? Reset PIN'));
      await tester.tap(find.text('Lupa PIN? Reset PIN'));
      await tester.pumpAndSettle();

      expect(find.text('Biometrik Tidak Tersedia'), findsOneWidget);
      expect(find.text('Reset & Hapus Data'), findsOneWidget);
      await tester.tap(find.text('Batal'));
      await tester.pumpAndSettle();
    },
  );

  testWidgets(
    'AccountView switches language ID <-> EN and persists preference',
    (tester) async {
      final db = AppDatabase(NativeDatabase.memory());
      final security = PinSecurityService(inMemory: <String, String>{});
      await tester.runAsync(
        () => security.setupSoloStore(
          storeName: 'Warung Maju',
          ownerName: 'Budi',
          pin: '123456',
        ),
      );
      final info = await security.getStoreInfo();

      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            databaseProvider.overrideWithValue(db),
            pinSecurityProvider.overrideWithValue(security),
            initialStoreInfoProvider.overrideWithValue(info),
            initialAppModeProvider.overrideWithValue(
              PinSecurityService.modeSolo,
            ),
          ],
          child: Consumer(
            builder: (context, ref, _) {
              final locale = ref.watch(localeProvider);
              return MaterialApp(
                locale: locale,
                supportedLocales: AppLocalizations.supportedLocales,
                localizationsDelegates: AppLocalizations.localizationsDelegates,
                home: const AccountView(),
              );
            },
          ),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.text('Status Terminal'), findsOneWidget);
      expect(find.text('Bahasa (ID)'), findsOneWidget);

      await tester.ensureVisible(find.text('Bahasa (ID)'));
      await tester.tap(find.text('Bahasa (ID)'));
      await tester.pumpAndSettle();

      await tester.tap(find.text('English'));
      await tester.pumpAndSettle();

      expect(find.text('Terminal Status'), findsOneWidget);
      expect(find.text('Language (EN)'), findsOneWidget);
      expect(await security.getLocaleCode(), 'en');

      await tester.pumpWidget(const SizedBox());
      await tester.pump(const Duration(milliseconds: 10));
      await db.close();
    },
  );

  testWidgets('InventoryView renders localized ID and EN strings cleanly', (
    tester,
  ) async {
    final db = AppDatabase(NativeDatabase.memory());
    await db.upsertLocalProduct(
      id: 'prod-1',
      name: 'Kopi Susu',
      sellingPrice: 18000,
      currentStock: 3,
    );

    for (final code in ['id', 'en']) {
      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            databaseProvider.overrideWithValue(db),
            initialAppModeProvider.overrideWithValue(
              PinSecurityService.modeSolo,
            ),
            initialStoreInfoProvider.overrideWithValue({
              'id': 'solo-store',
              'name': 'Warung',
            }),
          ],
          child: MaterialApp(
            locale: Locale(code),
            supportedLocales: AppLocalizations.supportedLocales,
            localizationsDelegates: AppLocalizations.localizationsDelegates,
            home: const Scaffold(body: InventoryView()),
          ),
        ),
      );
      await tester.pumpAndSettle();

      if (code == 'id') {
        expect(find.text('Stok Produk'), findsOneWidget);
        expect(find.text('Sisa 3 · Restok'), findsOneWidget);
        expect(find.text('Atur'), findsOneWidget);
      } else {
        expect(find.text('Inventory'), findsOneWidget);
        expect(find.text('Only 3 Left · Reorder'), findsOneWidget);
        expect(find.text('Adjust'), findsOneWidget);
      }
    }

    await tester.pumpWidget(const SizedBox());
    await tester.pump(const Duration(milliseconds: 10));
    await db.close();
  });

  testWidgets(
    'PinLockView exposes Semantics labels for PIN dots and action keys',
    (tester) async {
      final semantics = tester.ensureSemantics();
      final security = PinSecurityService(inMemory: <String, String>{});
      await tester.runAsync(
        () => security.setupSoloStore(
          storeName: 'Warung Maju',
          ownerName: 'Budi',
          pin: '123456',
        ),
      );
      final info = await security.getStoreInfo();

      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            pinSecurityProvider.overrideWithValue(security),
            initialStoreInfoProvider.overrideWithValue(info),
            initialAppModeProvider.overrideWithValue(
              PinSecurityService.modeSolo,
            ),
          ],
          child: const MaterialApp(
            locale: Locale('id'),
            supportedLocales: AppLocalizations.supportedLocales,
            localizationsDelegates: AppLocalizations.localizationsDelegates,
            home: PinLockView(),
          ),
        ),
      );
      await tester.pumpAndSettle();

      expect(
        find.bySemanticsLabel('PIN 0 dari 6 digit terisi'),
        findsOneWidget,
      );
      expect(find.bySemanticsLabel('Bersihkan PIN'), findsOneWidget);
      expect(find.bySemanticsLabel('Hapus satu digit'), findsOneWidget);
      semantics.dispose();
    },
  );

  testWidgets(
    'InventoryView and PosShell render without overflow at TextScaler 1.8x',
    (tester) async {
      tester.view.physicalSize = const Size(390, 884);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);

      final db = AppDatabase(NativeDatabase.memory());
      await db.upsertLocalProduct(
        id: 'prod-1',
        name: 'Kopi Susu Gula Aren Spesial',
        sellingPrice: 18000,
        currentStock: 3,
      );

      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            databaseProvider.overrideWithValue(db),
            initialAppModeProvider.overrideWithValue(
              PinSecurityService.modeSolo,
            ),
            initialStoreInfoProvider.overrideWithValue({
              'id': 'solo-store',
              'name': 'Warung Maju',
            }),
          ],
          child: MaterialApp(
            locale: const Locale('id'),
            supportedLocales: AppLocalizations.supportedLocales,
            localizationsDelegates: AppLocalizations.localizationsDelegates,
            builder: (context, child) => MediaQuery(
              data: MediaQuery.of(context)
                  .copyWith(textScaler: const TextScaler.linear(1.8)),
              child: child!,
            ),
            home: const PosShell(),
          ),
        ),
      );
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 300));
      expect(tester.takeException(), isNull);

      await tester.tap(find.text('Stok').last);
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 500));
      expect(tester.takeException(), isNull);
      expect(find.byType(InventoryView), findsOneWidget);

      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            databaseProvider.overrideWithValue(db),
            initialAppModeProvider.overrideWithValue(
              PinSecurityService.modeSolo,
            ),
            initialStoreInfoProvider.overrideWithValue({
              'id': 'solo-store',
              'name': 'Warung Maju',
            }),
          ],
          child: MaterialApp(
            locale: const Locale('id'),
            supportedLocales: AppLocalizations.supportedLocales,
            localizationsDelegates: AppLocalizations.localizationsDelegates,
            builder: (context, child) => MediaQuery(
              data: MediaQuery.of(context)
                  .copyWith(textScaler: const TextScaler.linear(1.8)),
              child: child!,
            ),
            home: const Scaffold(body: InventoryView()),
          ),
        ),
      );
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);

      final addBtnSize = tester.getSize(find.widgetWithText(InkWell, 'Produk'));
      expect(addBtnSize.height, greaterThanOrEqualTo(48));

      final adjustFinder = find.widgetWithText(OutlinedButton, 'Atur');
      expect(adjustFinder, findsOneWidget);
      expect(tester.getSize(adjustFinder).height, greaterThanOrEqualTo(48));

      await tester.pumpWidget(const SizedBox());
      await tester.pump(const Duration(milliseconds: 10));
      await db.close();
    },
  );
}
