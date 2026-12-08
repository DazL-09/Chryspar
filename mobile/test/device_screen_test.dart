import 'package:dio/dio.dart';
import 'package:drift/native.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:chryspar_mobile/core/security/pin_security_service.dart';
import 'package:chryspar_mobile/data/local/database.dart';
import 'package:chryspar_mobile/presentation/providers/app_providers.dart';
import 'package:chryspar_mobile/presentation/screens/device_screen.dart';
import 'package:chryspar_mobile/presentation/screens/pin_lock_screen.dart';

/// Answers the device endpoints and the catalogue refresh without a network.
Dio _stubDio() {
  final dio = Dio(BaseOptions(baseUrl: 'http://localhost:8000'));
  dio.interceptors.add(
    InterceptorsWrapper(
      onRequest: (options, handler) {
        final path = options.path;
        dynamic data = <String, dynamic>{'success': true, 'data': <dynamic>[]};
        if (path.endsWith('/auth/me')) {
          data = {
            'success': true,
            'data': {
              'user': {'id': 'u1', 'role': 'OWNER', 'mfa_enabled': true},
              'mfa_verified': true,
              'storeId': 'store-dago',
              'company': {'id': 'company-1', 'name': 'Kopi Dago'},
              'stores': [
                {'id': 'store-dago', 'name': 'Outlet Dago'},
                {'id': 'store-bandung', 'name': 'Outlet Bandung'},
              ],
            },
          };
        }
        handler.resolve(Response<dynamic>(
          requestOptions: options,
          statusCode: 200,
          data: data,
        ));
      },
    ),
  );
  return dio;
}

void main() {
  testWidgets('[T-DEV-07] Moving the terminal to another outlet clears the old cache',
      (tester) async {
    final storage = <String, String>{};
    final pinSecurity = PinSecurityService(inMemory: storage);
    final database = AppDatabase(NativeDatabase.memory());

    await pinSecurity.saveDeviceToken('owner-token');
    await pinSecurity.saveServerUrl('http://localhost:8000');
    await pinSecurity.saveStoreInfo({
      'id': 'store-dago',
      'name': 'Outlet Dago',
      'company_name': 'Kopi Dago',
    });
    await pinSecurity.saveCashiers([
      {'id': 'cashier-dago', 'name': 'Siti'}
    ]);
    await database.upsertProducts([
      LocalProduct(
        id: 'prod-dago',
        name: 'Kopi Susu',
        sellingPrice: BigInt.from(25000),
        currentStock: 5,
        isActive: true,
      )
    ]);

    addTearDown(database.close);

    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          pinSecurityProvider.overrideWithValue(pinSecurity),
          dioProvider.overrideWithValue(_stubDio()),
          databaseProvider.overrideWithValue(database),
          initialStoreInfoProvider.overrideWithValue({
            'id': 'store-dago',
            'name': 'Outlet Dago',
            'company_name': 'Kopi Dago',
          }),
        ],
        child: const MaterialApp(home: DeviceScreen()),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Outlet Dago'), findsWidgets);
    expect(find.text('Outlet Bandung'), findsOneWidget);

    await tester.tap(find.text('Outlet Bandung'));
    await tester.pumpAndSettle();
    await tester.tap(find.widgetWithText(ElevatedButton, 'Pindahkan Perangkat'));
    await tester.pumpAndSettle();
    await tester.tap(find.widgetWithText(ElevatedButton, 'Pindahkan'));
    await tester.pumpAndSettle();

    // Previous outlet's cached identity, staff and catalogue are gone.
    final storeInfo = await pinSecurity.getStoreInfo();
    expect(storeInfo?['name'], 'Outlet Bandung');
    expect(await pinSecurity.getCashiers(), isEmpty);
    expect(await database.select(database.localProducts).get(), isEmpty);

    // The owner lands back on the PIN lock, labelled with the new outlet.
    expect(find.byType(PinLockScreen), findsOneWidget);
    expect(find.text('Outlet Bandung · Device Bound'), findsOneWidget);
  });
}
