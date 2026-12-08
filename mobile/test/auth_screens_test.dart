import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:chryspar_mobile/core/security/pin_security_service.dart';
import 'package:chryspar_mobile/presentation/providers/app_providers.dart';
import 'package:chryspar_mobile/presentation/screens/pin_lock_screen.dart';
import 'package:chryspar_mobile/presentation/screens/setup_screen.dart';
import 'package:chryspar_mobile/presentation/screens/sign_in_screen.dart';
import 'package:chryspar_mobile/presentation/screens/sign_up_screen.dart';
import 'package:chryspar_mobile/presentation/screens/splash_screen.dart';

Widget _app(Widget home, {Map<String, dynamic>? storeInfo}) {
  return ProviderScope(
    overrides: [
      pinSecurityProvider.overrideWithValue(PinSecurityService(inMemory: <String, String>{})),
      initialStoreInfoProvider.overrideWithValue(storeInfo),
    ],
    child: MaterialApp(home: home),
  );
}

void main() {
  testWidgets('[T-AUTH-UI-04] Sign in validates before touching Firebase', (tester) async {
    await tester.pumpWidget(_app(const SignInScreen()));

    await tester.tap(find.widgetWithText(ElevatedButton, 'Masuk'));
    await tester.pump();

    expect(find.text('Email dan password wajib diisi.'), findsOneWidget);

    await tester.enterText(find.widgetWithText(TextField, 'Email'), 'bukan-email');
    await tester.enterText(find.widgetWithText(TextField, 'Password'), 'rahasia123');
    await tester.tap(find.widgetWithText(ElevatedButton, 'Masuk'));
    await tester.pump();

    expect(find.text('Format email tidak valid.'), findsOneWidget);
  });

  testWidgets('[T-AUTH-UI-05] An unpaired first run lands on sign-in', (tester) async {
    await tester.pumpWidget(_app(const SplashScreen()));
    await tester.pump(const Duration(seconds: 1));
    await tester.pumpAndSettle();

    expect(find.byType(SignInScreen), findsOneWidget);
    expect(find.byType(PinLockScreen), findsNothing);
  });

  testWidgets('[T-AUTH-UI-07] A paired terminal still lands on the PIN lock', (tester) async {
    await tester.pumpWidget(
      _app(
        const SplashScreen(),
        storeInfo: {
          'id': 'store-dago',
          'name': 'Outlet Dago',
          'company_name': 'Kopi Dago',
        },
      ),
    );
    await tester.pump(const Duration(seconds: 1));
    await tester.pumpAndSettle();

    expect(find.byType(PinLockScreen), findsOneWidget);
    expect(find.text('Outlet Dago · Device Bound'), findsOneWidget);
  });

  testWidgets('[T-AUTH-UI-06] Setup is pairing only and asks for an owner session', (tester) async {
    await tester.pumpWidget(_app(const SetupScreen()));
    await tester.pumpAndSettle();

    expect(find.byType(SignUpScreen), findsNothing);
    expect(find.widgetWithText(TextField, 'Email'), findsNothing);
    expect(find.widgetWithText(TextField, 'Password'), findsNothing);

    await tester.tap(find.widgetWithText(ElevatedButton, 'Pairing & Unduh Data'));
    await tester.pumpAndSettle();

    expect(find.textContaining('Masuk sebagai owner terlebih dahulu'), findsOneWidget);
  });
}
