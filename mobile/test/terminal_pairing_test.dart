import 'package:drift/native.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:chryspar_mobile/core/auth/terminal_pairing_service.dart';
import 'package:chryspar_mobile/core/security/pin_security_service.dart';
import 'package:chryspar_mobile/data/local/database.dart';

void main() {
  group('Re-pairing a terminal (ADR-0003)', () {
    late AppDatabase database;
    late Map<String, String> storage;
    late PinSecurityService pinSecurity;
    late TerminalPairingService pairing;

    setUp(() {
      database = AppDatabase(NativeDatabase.memory());
      storage = <String, String>{};
      pinSecurity = PinSecurityService(inMemory: storage);
      pairing = TerminalPairingService(
        pinSecurity: pinSecurity,
        database: database,
      );
    });

    tearDown(() async {
      await database.close();
    });

    Future<void> seedTerminal() async {
      await pinSecurity.saveDeviceToken('old-tenant-token');
      await pinSecurity.saveServerUrl('https://api.chryspar.test');
      await pinSecurity.saveStoreInfo({
        'id': 'store-dago',
        'name': 'Outlet Dago',
        'company_name': 'Kopi Dago',
      });
      await pinSecurity.saveCashiers([
        {'id': 'cashier-001', 'name': 'Siti Rahma', 'role': 'CASHIER'}
      ]);
      await database.upsertProducts([
        LocalProduct(
          id: 'prod-001',
          name: 'Kopi Susu',
          sellingPrice: BigInt.from(25000),
          currentStock: 10,
          isActive: true,
        )
      ]);
      await database.into(database.syncOutbox).insert(
            SyncOutboxCompanion.insert(
              recordId: 'order-001',
              recordType: 'ORDER',
              payloadJson: '{}',
              createdAt: DateTime(2026, 12, 1),
            ),
          );
    }

    test('[T-MOB-08] A different business discards the previous tenant', () async {
      await seedTerminal();
      final fingerprint = await pinSecurity.getOrCreateDeviceFingerprint();

      final discarded = await pairing.discardPreviousTenant(
        storeId: 'store-bandung',
        companyName: 'Toko Baru',
      );

      expect(discarded, isTrue);
      expect(await pinSecurity.getStoreInfo(), isNull);
      expect(await pinSecurity.getCashiers(), isEmpty);
      expect(await database.select(database.localProducts).get(), isEmpty);
      expect(await database.getPendingOutbox(), isEmpty);

      // The hardware keeps its identity so the new binding reuses this device.
      expect(await pinSecurity.getOrCreateDeviceFingerprint(), fingerprint);
      expect(await pinSecurity.getServerUrl(), 'https://api.chryspar.test');
    });

    test('[T-MOB-09] The same business and outlet keeps cached data', () async {
      await seedTerminal();

      final discarded = await pairing.discardPreviousTenant(
        storeId: 'store-dago',
        companyName: 'Kopi Dago',
      );

      expect(discarded, isFalse);
      final storeInfo = await pinSecurity.getStoreInfo();
      expect(storeInfo?['name'], 'Outlet Dago');
      expect(await pinSecurity.getCashiers(), hasLength(1));
      expect(await database.select(database.localProducts).get(), hasLength(1));
      expect(await database.getPendingOutbox(), hasLength(1));
      expect(await pinSecurity.getDeviceToken(), 'old-tenant-token');
    });
  });
}
