import 'package:chryspar_mobile/core/theme/app_theme.dart';
import 'package:chryspar_mobile/data/local/database.dart';
import 'package:chryspar_mobile/data/repositories/sync_repository.dart';
import 'package:chryspar_mobile/l10n/app_localizations.dart';
import 'package:chryspar_mobile/presentation/providers/app_providers.dart';
import 'package:chryspar_mobile/presentation/views/basket_view.dart';
import 'package:chryspar_mobile/presentation/views/checkout_dialog.dart';
import 'package:chryspar_mobile/presentation/views/pos_catalog_view.dart';
import 'package:chryspar_mobile/presentation/widgets/app_ui.dart';
import 'package:dio/dio.dart';
import 'package:drift/native.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  testWidgets('[#57] ProductThumb renders Image.network when imageUrl is provided and falls back on empty', (tester) async {
    await tester.pumpWidget(
      const MaterialApp(
        home: Scaffold(
          body: Row(
            children: [
              ProductThumb(size: 56, imageUrl: null),
              ProductThumb(size: 56, imageUrl: 'https://example.com/kopi.png'),
            ],
          ),
        ),
      ),
    );

    expect(find.byIcon(Icons.local_cafe_outlined), findsOneWidget);
    expect(find.byType(Image), findsOneWidget);
  });

  testWidgets('[#58] PosCatalogView highlights selected cart item and switches + circle to - qty + pill', (tester) async {
    final db = AppDatabase(NativeDatabase.memory());
    await db.upsertLocalProduct(
      id: 'prod-1',
      name: 'Kopi Susu',
      sellingPrice: 18000,
      currentStock: 10,
    );

    await tester.pumpWidget(
      ProviderScope(
        overrides: [databaseProvider.overrideWithValue(db)],
        child: MaterialApp(
          locale: const Locale('en'),
          supportedLocales: AppLocalizations.supportedLocales,
          localizationsDelegates: AppLocalizations.localizationsDelegates,
          theme: AppTheme.lightTheme,
          home: const Scaffold(body: PosCatalogView()),
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.byIcon(Icons.add), findsOneWidget);
    expect(find.byIcon(Icons.remove), findsNothing);

    await tester.tap(find.byIcon(Icons.add));
    await tester.pumpAndSettle();

    expect(find.byIcon(Icons.remove), findsOneWidget);
    expect(find.byIcon(Icons.add), findsOneWidget);
    expect(find.text('1'), findsOneWidget);

    await tester.tap(find.byIcon(Icons.remove));
    await tester.pumpAndSettle();

    expect(find.byIcon(Icons.add), findsOneWidget);
    expect(find.byIcon(Icons.remove), findsNothing);

    await tester.pumpWidget(const SizedBox());
    await tester.pump(const Duration(milliseconds: 10));
    await db.close();
  });

  testWidgets('[#59] BasketView allows manual Customer Name input and SyncRepository persists customerName', (tester) async {
    final db = AppDatabase(NativeDatabase.memory());
    await db.upsertLocalProduct(
      id: 'prod-1',
      name: 'Kopi Susu',
      sellingPrice: 18000,
      currentStock: 10,
    );
    final prod = (await db.select(db.localProducts).get()).first;

    final container = ProviderContainer(
      overrides: [databaseProvider.overrideWithValue(db)],
    );
    container.read(cartProvider.notifier).addProduct(prod);

    await tester.pumpWidget(
      UncontrolledProviderScope(
        container: container,
        child: MaterialApp(
          locale: const Locale('en'),
          supportedLocales: AppLocalizations.supportedLocales,
          localizationsDelegates: AppLocalizations.localizationsDelegates,
          theme: AppTheme.lightTheme,
          home: const BasketView(),
        ),
      ),
    );
    await tester.pumpAndSettle();

    await tester.tap(find.text('Select Customer Name'));
    await tester.pumpAndSettle();

    await tester.enterText(find.byType(TextField), 'Budi Santoso');
    await tester.tap(find.text('Simpan'));
    await tester.pumpAndSettle();

    expect(find.text('Budi Santoso'), findsWidgets);

    final repo = SyncRepository(database: db, client: Dio());
    await repo.saveAndEnqueueOrder(
      orderId: 'order-1',
      shiftId: 'shift-1',
      invoiceNumber: 'INV/TEST/1',
      totalAmount: BigInt.from(18000),
      paymentMethod: 'CASH',
      paymentAmount: BigInt.from(20000),
      changeAmount: BigInt.from(2000),
      customerName: 'Budi Santoso',
      createdAt: DateTime.now(),
      items: [
        {
          'id': 'item-1',
          'product_id': 'prod-1',
          'product_name': 'Kopi Susu',
          'quantity': 1,
          'unit_price': 18000,
          'subtotal': 18000,
        },
      ],
    );

    final orders = await db.select(db.localOrders).get();
    expect(orders.first.customerName, 'Budi Santoso');

    await tester.pumpWidget(const SizedBox());
    await tester.pump(const Duration(milliseconds: 10));
    container.dispose();
    await db.close();
  });

  testWidgets('[#59b] BasketView clear-all animates cards out before emptying', (tester) async {
    final db = AppDatabase(NativeDatabase.memory());
    await db.upsertLocalProduct(
      id: 'prod-1',
      name: 'Kopi Susu',
      sellingPrice: 18000,
      currentStock: 10,
    );
    await db.upsertLocalProduct(
      id: 'prod-2',
      name: 'Teh Manis',
      sellingPrice: 12000,
      currentStock: 10,
    );
    final products = await db.select(db.localProducts).get();

    final container = ProviderContainer(
      overrides: [databaseProvider.overrideWithValue(db)],
    );
    for (final product in products) {
      container.read(cartProvider.notifier).addProduct(product);
    }

    await tester.pumpWidget(
      UncontrolledProviderScope(
        container: container,
        child: MaterialApp(
          locale: const Locale('en'),
          supportedLocales: AppLocalizations.supportedLocales,
          localizationsDelegates: AppLocalizations.localizationsDelegates,
          theme: AppTheme.lightTheme,
          home: const BasketView(),
        ),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.text('Kopi Susu'), findsOneWidget);
    expect(find.text('Teh Manis'), findsOneWidget);

    await tester.tap(find.byIcon(Icons.delete_sweep_outlined));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 200));
    expect(find.text('Kopi Susu'), findsOneWidget);
    expect(find.text('Teh Manis'), findsOneWidget);

    await tester.pump(const Duration(milliseconds: 300));
    expect(find.text('Basket is empty'), findsOneWidget);
    expect(container.read(cartProvider), isEmpty);

    await tester.pumpWidget(const SizedBox());
    await tester.pump(const Duration(milliseconds: 10));
    container.dispose();
    await db.close();
  });

  testWidgets('[#60] CheckoutDialog QRIS mode shows Camera upload button', (tester) async {
    final db = AppDatabase(NativeDatabase.memory());
    await db.upsertLocalProduct(
      id: 'prod-1',
      name: 'Kopi Susu',
      sellingPrice: 18000,
      currentStock: 10,
    );
    final prod = (await db.select(db.localProducts).get()).first;
    final container = ProviderContainer(
      overrides: [databaseProvider.overrideWithValue(db)],
    );
    container.read(cartProvider.notifier).addProduct(prod);

    await tester.pumpWidget(
      UncontrolledProviderScope(
        container: container,
        child: MaterialApp(
          locale: const Locale('id'),
          supportedLocales: AppLocalizations.supportedLocales,
          localizationsDelegates: AppLocalizations.localizationsDelegates,
          theme: AppTheme.lightTheme,
          home: const Scaffold(
            body: CheckoutDialog(paymentMethod: 'QRIS', customerName: 'Budi'),
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Foto Bukti Pembayaran (Kamera)'), findsOneWidget);
    expect(find.byIcon(Icons.camera_alt_outlined), findsOneWidget);

    await tester.pumpWidget(const SizedBox());
    await tester.pump(const Duration(milliseconds: 10));
    container.dispose();
    await db.close();
  });
}
