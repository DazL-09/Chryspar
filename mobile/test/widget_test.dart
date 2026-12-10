import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:chryspar_mobile/core/security/pin_security_service.dart';
import 'package:chryspar_mobile/l10n/app_localizations.dart';
import 'package:chryspar_mobile/presentation/providers/app_providers.dart';
import 'package:chryspar_mobile/presentation/screens/pin_lock_screen.dart';

/// Pumps the PIN lock with the same pre-loaded store info that main() seeds
/// into [initialStoreInfoProvider] before the first frame.
Future<void> _pumpPinLock(WidgetTester tester, {Map<String, dynamic>? storeInfo}) async {
  final testStorage = <String, String>{};
  final mockSecurity = PinSecurityService(inMemory: testStorage);

  await tester.pumpWidget(
    ProviderScope(
      overrides: [
        pinSecurityProvider.overrideWithValue(mockSecurity),
        initialStoreInfoProvider.overrideWithValue(storeInfo),
      ],
      child: const MaterialApp(
        locale: Locale('en'),
        supportedLocales: AppLocalizations.supportedLocales,
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        home: PinLockScreen(),
      ),
    ),
  );
  await tester.pumpAndSettle();
}

void main() {
  testWidgets('[T-MOB-10] PIN lock shows the persisted outlet with nobody signed in',
      (WidgetTester tester) async {
    await _pumpPinLock(tester, storeInfo: {
      'id': 'store-dago',
      'name': 'Outlet Dago',
      'company_name': 'Kopi Dago',
    });

    expect(find.text('Outlet Dago · Device Bound'), findsOneWidget);
  });

  testWidgets('[T-MOB-11] An unpaired terminal says so instead of inventing an outlet',
      (WidgetTester tester) async {
    await _pumpPinLock(tester);

    expect(find.text('Terminal belum diatur'), findsOneWidget);
    expect(find.textContaining('Device Bound'), findsNothing);
    expect(find.textContaining('Outlet'), findsNothing);
  });
}
