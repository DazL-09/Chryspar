import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:chryspar_mobile/core/security/pin_security_service.dart';
import 'package:chryspar_mobile/data/local/database.dart';
import 'package:chryspar_mobile/presentation/providers/app_providers.dart';
import 'package:chryspar_mobile/presentation/screens/account_screen.dart';
import 'package:chryspar_mobile/presentation/screens/email_verification_screen.dart';
import 'package:drift/native.dart';
import 'package:chryspar_mobile/presentation/screens/onboarding_screen.dart';
import 'package:chryspar_mobile/presentation/screens/pin_lock_screen.dart';
import 'package:chryspar_mobile/presentation/screens/setup_mode_screen.dart';
import 'package:chryspar_mobile/presentation/screens/setup_pin_screen.dart';
import 'package:chryspar_mobile/presentation/screens/sign_in_screen.dart';
import 'package:chryspar_mobile/presentation/screens/sign_up_screen.dart';
import 'package:chryspar_mobile/presentation/screens/splash_screen.dart';

Widget _app(Widget home, {Map<String, dynamic>? storeInfo, String? mode}) {
  return ProviderScope(
    overrides: [
      pinSecurityProvider.overrideWithValue(PinSecurityService(inMemory: <String, String>{})),
      initialStoreInfoProvider.overrideWithValue(storeInfo),
      initialAppModeProvider.overrideWithValue(mode),
    ],
    child: MaterialApp(home: home),
  );
}

void main() {
  testWidgets('[T-AUTH-UI-05] An unconfigured first run lands on OnboardingScreen after splash', (tester) async {
    await tester.pumpWidget(_app(const SplashScreen()));
    await tester.pump(const Duration(milliseconds: 2300));
    await tester.pumpAndSettle();

    expect(find.byType(OnboardingScreen), findsOneWidget);
    expect(find.byType(PinLockScreen), findsNothing);
  });

  testWidgets('[T-AUTH-UI-07] A paired team terminal still lands on the PIN lock', (tester) async {
    await tester.pumpWidget(
      _app(
        const SplashScreen(),
        storeInfo: {
          'id': 'store-dago',
          'name': 'Outlet Dago',
          'company_name': 'Kopi Dago',
        },
        mode: PinSecurityService.modeTeam,
      ),
    );
    await tester.pump(const Duration(milliseconds: 2300));
    await tester.pumpAndSettle();

    expect(find.byType(PinLockScreen), findsOneWidget);
    expect(find.text('Outlet Dago · Device Bound'), findsOneWidget);
  });

  testWidgets('[T-AUTH-UI-08] A configured solo terminal lands on the PIN lock with Solo Lokal badge', (tester) async {
    await tester.pumpWidget(
      _app(
        const SplashScreen(),
        storeInfo: {
          'id': 'solo-store',
          'name': 'Warung Maju',
          'company_name': 'Warung Maju',
        },
        mode: PinSecurityService.modeSolo,
      ),
    );
    await tester.pump(const Duration(milliseconds: 2300));
    await tester.pumpAndSettle();

    expect(find.byType(PinLockScreen), findsOneWidget);
    expect(find.text('Warung Maju · Solo Lokal'), findsOneWidget);
  });

  testWidgets('[T-AUTH-UI-09] Paired Team terminal with unset PIN offers SetupPinScreen', (tester) async {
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
          initialAppModeProvider.overrideWithValue(PinSecurityService.modeTeam),
        ],
        child: const MaterialApp(home: PinLockScreen()),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Atur PIN Pertama Kali (Kasir Baru)'), findsOneWidget);
    expect(find.text('TAMBAH / DAFTAR KASIR'), findsOneWidget);
    await tester.tap(find.text('Atur PIN Pertama Kali (Kasir Baru)'));
    await tester.pumpAndSettle();

    expect(find.byType(SetupPinScreen), findsOneWidget);
  });

  testWidgets('[T-AUTH-UI-10] SetupModeScreen Team option opens Cashier SignInScreen and SignUpScreen', (tester) async {
    await tester.pumpWidget(_app(const SetupModeScreen()));
    await tester.tap(find.text('Tim / Kasir (Gabung Toko)'));
    await tester.pumpAndSettle();

    expect(find.byType(SignInScreen), findsOneWidget);
    expect(find.text('Sign In'), findsOneWidget);

    await tester.tap(find.text('Daftar'));
    await tester.pumpAndSettle();

    expect(find.byType(SignUpScreen), findsOneWidget);
    expect(find.text('Sign Up'), findsOneWidget);
    expect(find.text('Nama Bisnis'), findsNothing);
  });

  testWidgets('[T-AUTH-UI-11] OnboardingScreen steps through 4 slides or skips to SetupModeScreen', (tester) async {
    await tester.pumpWidget(_app(const OnboardingScreen()));
    expect(find.text('PERANGKAT BARU & LOGIN'), findsOneWidget);

    await tester.tap(find.byIcon(Icons.arrow_forward));
    await tester.pumpAndSettle();
    expect(find.text('BUKA SHIFT KASIR'), findsOneWidget);

    await tester.tap(find.text('Lewati'));
    await tester.pumpAndSettle();
    expect(find.byType(SetupModeScreen), findsOneWidget);
  });

  testWidgets('[T-AUTH-UI-12] AuthField toggles password peek and SignUpScreen checks password confirmation', (tester) async {
    await tester.pumpWidget(_app(const SignUpScreen()));

    expect(find.widgetWithText(TextField, 'Konfirmasi Password'), findsOneWidget);
    expect(find.byIcon(Icons.visibility_outlined), findsNWidgets(2));

    await tester.tap(find.byIcon(Icons.visibility_outlined).first);
    await tester.pump();
    expect(find.byIcon(Icons.visibility_off_outlined), findsOneWidget);

    await tester.enterText(find.widgetWithText(TextField, 'Nama Kasir'), 'Budi');
    await tester.enterText(find.widgetWithText(TextField, 'Email'), 'budi@toko.id');
    await tester.enterText(find.widgetWithText(TextField, 'Password'), 'secret123');
    await tester.enterText(find.widgetWithText(TextField, 'Konfirmasi Password'), 'different123');
    final submitBtn = find.widgetWithText(ElevatedButton, 'Daftar Kasir');
    await tester.ensureVisible(submitBtn);
    await tester.tap(submitBtn);
    await tester.pump();

    expect(find.text('Konfirmasi password tidak cocok.'), findsOneWidget);
  });

  testWidgets('[T-AUTH-UI-13] EmailVerificationScreen renders email, verify CTA, and resend cooldown', (tester) async {
    await tester.pumpWidget(_app(const EmailVerificationScreen(email: 'kasir@toko.id')));

    expect(find.text('Verifikasi Email'), findsOneWidget);
    expect(find.text('kasir@toko.id'), findsOneWidget);
    expect(find.text('Saya Sudah Verifikasi'), findsOneWidget);
    expect(find.text('Kirim Ulang Email (30d)'), findsOneWidget);

    await tester.pump(const Duration(seconds: 30));
    expect(find.text('Kirim Ulang Email Verifikasi'), findsOneWidget);
  });

  testWidgets('[T-AUTH-UI-14] SignInScreen Lupa Password opens dialog and validates email', (tester) async {
    await tester.pumpWidget(_app(const SignInScreen()));

    await tester.tap(find.text('Lupa Password?'));
    await tester.pumpAndSettle();

    expect(find.text('Reset Password'), findsOneWidget);
    await tester.tap(find.widgetWithText(ElevatedButton, 'Kirim Tautan'));
    await tester.pump();

    expect(find.text('Format email tidak valid.'), findsOneWidget);
  });

  testWidgets('[T-AUTH-UI-15] PinLockScreen shows Account Setting instead of Pairing Ulang Perangkat', (tester) async {
    final db = AppDatabase(NativeDatabase.memory());
    final security = PinSecurityService(inMemory: <String, String>{});
    await security.saveAppMode(PinSecurityService.modeTeam);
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
          initialAppModeProvider.overrideWithValue(PinSecurityService.modeTeam),
        ],
        child: const MaterialApp(home: PinLockScreen()),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('PAIRING ULANG PERANGKAT'), findsNothing);
    expect(find.byIcon(Icons.qr_code_scanner_outlined), findsNothing);
    expect(find.byIcon(Icons.account_circle_outlined), findsOneWidget);
    expect(find.text('ACCOUNT SETTING'), findsOneWidget);

    await tester.tap(find.text('ACCOUNT SETTING'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 400));

    expect(find.byType(AccountScreen), findsOneWidget);

    await tester.pumpWidget(const SizedBox());
    await tester.pump(const Duration(milliseconds: 10));
    await db.close();
  });
}
