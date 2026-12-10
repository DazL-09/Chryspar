import 'package:chryspar_mobile/core/security/argon2id.dart';
import 'package:chryspar_mobile/core/security/pin_security_service.dart';
import 'package:chryspar_mobile/data/local/database.dart';
import 'package:chryspar_mobile/presentation/providers/app_providers.dart';
import 'package:chryspar_mobile/presentation/screens/pin_lock_screen.dart';
import 'package:chryspar_mobile/presentation/screens/setup_mode_screen.dart';
import 'package:chryspar_mobile/presentation/screens/solo_setup_screen.dart';
import 'package:chryspar_mobile/services/json_backup_service.dart';
import 'package:drift/native.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('verifyArgon2idPhc matches backend @noble/hashes argon2id PHC hash', () {
    const phc = r'$argon2id$v=19$m=19456,t=2,p=1$MDEyMzQ1Njc4OWFiY2RlZg$f3d12C0EQIKpnZYH5jzcMOPeUh0nbjDEC5U1ah89jX0';
    expect(verifyArgon2idPhc('123456', phc), isTrue);
    expect(verifyArgon2idPhc('654321', phc), isFalse);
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
    expect(matched?['role'], 'CASHIER');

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

  testWidgets('SetupModeScreen navigates to SoloSetupScreen and configures local store', (tester) async {
    final security = PinSecurityService(inMemory: <String, String>{});

    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          pinSecurityProvider.overrideWithValue(security),
          initialStoreInfoProvider.overrideWithValue(null),
          initialAppModeProvider.overrideWithValue(null),
        ],
        child: const MaterialApp(home: SetupModeScreen()),
      ),
    );

    expect(find.text('Solo UMKM'), findsOneWidget);
    expect(find.text('Gabung ke Dashboard Pusat'), findsOneWidget);

    await tester.tap(find.text('Solo UMKM'));
    await tester.pumpAndSettle();

    expect(find.text('Pulihkan Data Sebelumnya'), findsOneWidget);
    await tester.tap(find.widgetWithText(ElevatedButton, 'Mulai Toko Baru'));
    await tester.pumpAndSettle();

    expect(find.byType(SoloSetupScreen), findsOneWidget);

    await tester.enterText(find.widgetWithText(TextField, 'Nama Toko / Usaha'), 'Toko Berkah');
    await tester.enterText(find.widgetWithText(TextField, 'Nama Pemilik / Kasir'), 'Sari');
    await tester.enterText(find.widgetWithText(TextField, 'PIN POS 6-Digit'), '654321');
    await tester.enterText(find.widgetWithText(TextField, 'Konfirmasi PIN 6-Digit'), '654321');
    await tester.tap(find.widgetWithText(ElevatedButton, 'Mulai Gunakan POS'));
    await tester.pumpAndSettle();

    expect(find.byType(PinLockScreen), findsOneWidget);
    expect(await security.getAppMode(), PinSecurityService.modeSolo);
  });
}
