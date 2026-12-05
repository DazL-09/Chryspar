import 'package:flutter_test/flutter_test.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:chryspar_mobile/core/security/pin_security_service.dart';
import 'package:chryspar_mobile/presentation/providers/app_providers.dart';
import 'package:chryspar_mobile/main.dart';

void main() {
  testWidgets('App renders PinLockScreen smoke test', (WidgetTester tester) async {
    final testStorage = <String, String>{};
    final mockSecurity = PinSecurityService(inMemory: testStorage);

    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          pinSecurityProvider.overrideWithValue(mockSecurity),
        ],
        child: const ChrysparMobileApp(),
      ),
    );

    expect(find.text('Masukkan 6-Digit PIN Kasir'), findsOneWidget);
    expect(find.text('Pengaturan / Pairing Toko'), findsOneWidget);
  });
}
