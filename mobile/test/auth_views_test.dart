import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:chryspar_mobile/core/security/pin_security_service.dart';
import 'package:chryspar_mobile/data/local/database.dart';
import 'package:chryspar_mobile/l10n/app_localizations.dart';
import 'package:chryspar_mobile/presentation/providers/app_providers.dart';
import 'package:chryspar_mobile/presentation/views/account_view.dart';
import 'package:drift/native.dart';
import 'package:chryspar_mobile/presentation/views/onboarding_view.dart';
import 'package:chryspar_mobile/presentation/views/pair_device_view.dart';
import 'package:chryspar_mobile/presentation/views/pin_lock_view.dart';
import 'package:chryspar_mobile/presentation/views/setup_mode_view.dart';
import 'package:chryspar_mobile/presentation/views/setup_pin_view.dart';

Widget _app(Widget home, {Map<String, dynamic>? storeInfo, String? mode}) {
  return ProviderScope(
    overrides: [
      pinSecurityProvider.overrideWithValue(
        PinSecurityService(inMemory: <String, String>{}),
      ),
      initialStoreInfoProvider.overrideWithValue(storeInfo),
      initialAppModeProvider.overrideWithValue(mode),
    ],
    child: MaterialApp(
      locale: const Locale('id'),
      supportedLocales: AppLocalizations.supportedLocales,
      localizationsDelegates: AppLocalizations.localizationsDelegates,
      home: home,
    ),
  );
}

void main() {
  testWidgets(
    '[T-AUTH-UI-05] An unconfigured first run renders OnboardingView',
    (tester) async {
      await tester.pumpWidget(_app(const OnboardingView()));
      await tester.pumpAndSettle();

      expect(find.byType(OnboardingView), findsOneWidget);
      expect(find.byType(PinLockView), findsNothing);
    },
  );

  testWidgets('[T-AUTH-UI-07] A paired team terminal lands on the PIN lock', (
    tester,
  ) async {
    await tester.pumpWidget(
      _app(
        const PinLockView(),
        storeInfo: {
          'id': 'store-dago',
          'name': 'Outlet Dago',
          'company_name': 'Kopi Dago',
        },
        mode: PinSecurityService.modeTeam,
      ),
    );
    await tester.pumpAndSettle();

    expect(find.byType(PinLockView), findsOneWidget);
    expect(find.text('Outlet Dago'), findsOneWidget);
    expect(find.textContaining('Perangkat Terikat'), findsNothing);
  });

  testWidgets(
    '[T-AUTH-UI-08] A configured solo terminal lands on the PIN lock with plain store name',
    (tester) async {
      await tester.pumpWidget(
        _app(
          const PinLockView(),
          storeInfo: {
            'id': 'solo-store',
            'name': 'Warung Maju',
            'company_name': 'Warung Maju',
          },
          mode: PinSecurityService.modeSolo,
        ),
      );
      await tester.pumpAndSettle();

      expect(find.byType(PinLockView), findsOneWidget);
      expect(find.text('Warung Maju'), findsOneWidget);
      expect(find.textContaining('Solo Lokal'), findsNothing);
    },
  );

  testWidgets(
    '[T-AUTH-UI-09] Paired Team terminal with unset PIN offers SetupPinView',
    (tester) async {
      final security = PinSecurityService(inMemory: <String, String>{});
      await security.saveAppMode(PinSecurityService.modeTeam);
      await security.saveStoreInfo({
        'id': 'store-dago',
        'name': 'Outlet Dago',
        'company_name': 'Kopi Dago',
      });
      await security.saveCashiers([
        {
          'id': 'user-1',
          'name': 'Kasir Baru',
          'role': 'CASHIER',
          'pin_hash': null,
        },
      ]);

      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            pinSecurityProvider.overrideWithValue(security),
            initialStoreInfoProvider.overrideWithValue({
              'id': 'store-dago',
              'name': 'Outlet Dago',
              'company_name': 'Kopi Dago',
            }),
            initialAppModeProvider.overrideWithValue(
              PinSecurityService.modeTeam,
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

      expect(find.text('Atur PIN Pertama Kali (Kasir Baru)'), findsOneWidget);
      await tester.tap(find.text('Atur PIN Pertama Kali (Kasir Baru)'));
      await tester.pumpAndSettle();

      expect(find.byType(SetupPinView), findsOneWidget);
      expect(find.text('Buat PIN Kasir'), findsOneWidget);

      await tester.enterText(find.byKey(const Key('setupPinField')), '123456');
      await tester.pumpAndSettle();
      await tester.enterText(
        find.byKey(const Key('setupConfirmPinField')),
        '111111',
      );
      await tester.pumpAndSettle();
      await tester.tap(find.text('Simpan PIN'));
      await tester.pumpAndSettle();
      expect(find.text('Konfirmasi PIN tidak cocok.'), findsOneWidget);
    },
  );

  testWidgets(
    '[T-AUTH-UI-10] SetupModeView Team option opens PairDeviceView directly',
    (tester) async {
      await tester.pumpWidget(_app(const SetupModeView()));
      await tester.tap(find.text('Gabung ke Dashboard Pusat'));
      await tester.pumpAndSettle();

      expect(find.byType(PairDeviceView), findsOneWidget);
      expect(find.text('Pasangkan Perangkat'), findsOneWidget);
    },
  );

  testWidgets(
    '[T-AUTH-UI-11] OnboardingView steps through 3 slides or skips to SetupModeView',
    (tester) async {
      await tester.pumpWidget(_app(const OnboardingView()));
      expect(find.text('Kelola Kasir Tanpa Ribet'), findsOneWidget);

      await tester.tap(find.byIcon(Icons.arrow_forward));
      await tester.pumpAndSettle();
      expect(find.text('Tetap Jalan Tanpa Internet'), findsOneWidget);

      await tester.tap(find.text('Lewati'));
      await tester.pumpAndSettle();
      expect(find.byType(SetupModeView), findsOneWidget);
    },
  );

  testWidgets(
    '[T-AUTH-UI-15] PinLockView top-left Account icon opens AccountView with full storage Log Out',
    (tester) async {
      final db = AppDatabase(NativeDatabase.memory());
      final security = PinSecurityService(inMemory: <String, String>{});
      await security.saveAppMode(PinSecurityService.modeTeam);
      await security.saveDeviceToken('chrdev_test_token');
      await security.saveStoreInfo({
        'id': 'store-dago',
        'name': 'Outlet Dago',
        'company_name': 'Kopi Dago',
      });

      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            databaseProvider.overrideWithValue(db),
            pinSecurityProvider.overrideWithValue(security),
            initialStoreInfoProvider.overrideWithValue({
              'id': 'store-dago',
              'name': 'Outlet Dago',
              'company_name': 'Kopi Dago',
            }),
            initialAppModeProvider.overrideWithValue(
              PinSecurityService.modeTeam,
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

      expect(find.text('PAIRING ULANG PERANGKAT'), findsNothing);
      expect(find.text('ACCOUNT SETTING'), findsNothing);
      expect(find.byIcon(Icons.qr_code_scanner_outlined), findsNothing);
      expect(find.byIcon(Icons.manage_accounts_outlined), findsOneWidget);
      expect(find.text('Lupa PIN? Hubungi Manager'), findsOneWidget);

      await tester.tap(find.byIcon(Icons.manage_accounts_outlined));
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 400));

      expect(find.byType(AccountView), findsOneWidget);
      expect(find.text('Tambah / Daftar Kasir'), findsNothing);

      final logOutBtn = find.text('Keluar');
      await tester.ensureVisible(logOutBtn);
      await tester.tap(logOutBtn);
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 400));

      expect(find.byType(SetupModeView), findsOneWidget);
      expect(await security.getDeviceToken(), isNull);
      expect(await security.getStoreInfo(), isNull);
      expect(await security.getAppMode(), isNull);

      await tester.pumpWidget(const SizedBox());
      await tester.pump(const Duration(milliseconds: 10));
      await db.close();
    },
  );

  testWidgets(
    '[T-AUTH-UI-16] PairDeviceView hides device name input and extracts opaque pairing tokens only',
    (tester) async {
      expect(
        extractPairingToken(
          'https://chryspar-cms.vercel.app/p/AbCdEfGhIjKlMnOpQrStUvWx',
        ),
        'AbCdEfGhIjKlMnOpQrStUvWx',
      );
      expect(
        extractPairingToken(
          'https://chryspar-cms.vercel.app/pair?code=AbCdEfGhIjKlMnOpQrStUvWx',
        ),
        'AbCdEfGhIjKlMnOpQrStUvWx',
      );
      expect(
        extractPairingToken('chryspar://pair?code=AbCdEfGhIjKlMnOpQrStUvWx'),
        'AbCdEfGhIjKlMnOpQrStUvWx',
      );
      expect(extractPairingToken('123456'), isNull);

      await tester.pumpWidget(_app(const PairDeviceView()));
      expect(find.text('Scan QR Code'), findsOneWidget);
      expect(find.text('Gunakan Link Pairing'), findsOneWidget);
      expect(find.text('Nama Perangkat (Opsional)'), findsNothing);
    },
  );

  testWidgets(
    '[T-AUTH-UI-17] PinLockView shows account selector before PIN pad when multiple cashiers exist',
    (tester) async {
      final db = AppDatabase(NativeDatabase.memory());
      final security = PinSecurityService(inMemory: <String, String>{});
      await security.saveAppMode(PinSecurityService.modeTeam);
      await security.saveDeviceToken('chrdev_test_token');
      await security.saveStoreInfo({
        'id': 'store-dago',
        'name': 'Outlet Dago',
        'company_name': 'Kopi Dago',
      });
      await security.saveCashiers([
        {'id': 'c1', 'name': 'Budi', 'role': 'CASHIER', 'pin_hash': 'hash1'},
        {'id': 'c2', 'name': 'Siti', 'role': 'MANAGER', 'pin_hash': 'hash2'},
      ]);

      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            databaseProvider.overrideWithValue(db),
            pinSecurityProvider.overrideWithValue(security),
            initialStoreInfoProvider.overrideWithValue({
              'id': 'store-dago',
              'name': 'Outlet Dago',
              'company_name': 'Kopi Dago',
            }),
            initialAppModeProvider.overrideWithValue(
              PinSecurityService.modeTeam,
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

      expect(find.text('Pilih Akun Kasir'), findsOneWidget);
      expect(find.text('Budi'), findsOneWidget);
      expect(find.text('Siti'), findsOneWidget);

      await tester.tap(find.text('Budi'));
      await tester.pumpAndSettle();

      expect(find.text('Budi · Kasir'), findsOneWidget);
      expect(find.text('Ganti Akun'), findsNothing);

      await tester.binding.handlePopRoute();
      await tester.pumpAndSettle();
      expect(find.text('Pilih Akun Kasir'), findsOneWidget);

      await tester.pumpWidget(const SizedBox());
      await tester.pump(const Duration(milliseconds: 10));
      await db.close();
    },
  );
}
