import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:chryspar_mobile/core/auth/firebase_auth_repository.dart';
import 'package:chryspar_mobile/core/security/pin_security_service.dart';

/// Intercepts the server-side logout call so the test never touches a network.
Dio _stubDio() {
  final dio = Dio(BaseOptions(baseUrl: 'http://localhost:8000'));
  dio.interceptors.add(
    InterceptorsWrapper(
      onRequest: (options, handler) => handler.resolve(
        Response<dynamic>(
          requestOptions: options,
          statusCode: 200,
          data: <String, dynamic>{},
        ),
      ),
    ),
  );
  return dio;
}

void main() {
  group('Owner sign-out keeps the terminal bound (ADR-0003)', () {
    late Map<String, String> storage;
    late PinSecurityService pinSecurity;
    late FirebaseAuthRepository authRepository;

    setUp(() {
      storage = <String, String>{};
      pinSecurity = PinSecurityService(inMemory: storage);
      authRepository = FirebaseAuthRepository(
        dio: _stubDio(),
        pinSecurityService: pinSecurity,
      );
    });

    test('[T-MOB-06] Logout clears the session token only', () async {
      // Paired terminal state that must survive a sign-out.
      await pinSecurity.saveDeviceToken('firebase-id-token');
      await pinSecurity.saveServerUrl('https://api.chryspar.test');
      await pinSecurity.saveStoreInfo({
        'id': 'store-dago',
        'name': 'Outlet Dago',
      });
      await pinSecurity.saveCashiers([
        {
          'id': 'cashier-001',
          'name': 'Siti Rahma',
          'role': 'CASHIER',
          'pin_hash': r'$2a$10$not-a-real-hash',
          'store_id': 'store-dago',
        }
      ]);
      final fingerprint = await pinSecurity.getOrCreateDeviceFingerprint();

      await authRepository.logout(serverUrl: 'http://localhost:8000');

      // Session is gone, so device-bound sync pauses until the next sign-in.
      expect(await pinSecurity.getDeviceToken(), isNull);

      // Terminal identity and offline PIN data survive.
      final storeInfo = await pinSecurity.getStoreInfo();
      expect(storeInfo?['name'], 'Outlet Dago');
      expect(await pinSecurity.getServerUrl(), 'https://api.chryspar.test');
      expect(await pinSecurity.getCashiers(), hasLength(1));
      expect((await pinSecurity.getCashiers()).first['name'], 'Siti Rahma');
      expect(await pinSecurity.getOrCreateDeviceFingerprint(), fingerprint);
    });

    test('[T-MOB-07] Clearing terminal data wipes every cached key', () async {
      await pinSecurity.saveDeviceToken('firebase-id-token');
      await pinSecurity.saveServerUrl('https://api.chryspar.test');
      await pinSecurity.saveStoreInfo({'id': 'store-dago', 'name': 'Outlet Dago'});
      await pinSecurity.saveCashiers([
        {'id': 'cashier-001', 'name': 'Siti Rahma'}
      ]);
      await pinSecurity.getOrCreateDeviceFingerprint();

      await pinSecurity.clearTerminalData();

      expect(storage, isEmpty);
      expect(await pinSecurity.getDeviceToken(), isNull);
      expect(await pinSecurity.getStoreInfo(), isNull);
      expect(await pinSecurity.getCashiers(), isEmpty);
      expect(await pinSecurity.getServerUrl(), isNull);
    });
  });
}
