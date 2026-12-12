import 'package:chryspar_mobile/core/theme/app_theme.dart';
import 'package:chryspar_mobile/data/local/database.dart';
import 'package:chryspar_mobile/l10n/app_localizations.dart';
import 'package:chryspar_mobile/presentation/providers/app_providers.dart';
import 'package:chryspar_mobile/presentation/views/history_view.dart';
import 'package:chryspar_mobile/presentation/views/home_dashboard_view.dart';
import 'package:chryspar_mobile/presentation/views/inventory_view.dart';
import 'package:chryspar_mobile/presentation/views/pos_catalog_view.dart';
import 'package:chryspar_mobile/presentation/views/pos_shell.dart';
import 'package:chryspar_mobile/presentation/views/shift_modal.dart';
import 'package:chryspar_mobile/presentation/widgets/app_ui.dart';
import 'package:drift/native.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

class _SyncingNotifier extends InitialSyncNotifier {
  @override
  bool build() => true;
}

/// Layout smoke test: every shell tab must build at 390x884 (Figma frame size)
/// without overflowing or throwing.
void main() {
  testWidgets('POS shell renders every tab at 390x884', (tester) async {
    tester.view.physicalSize = const Size(390, 884);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);

    final db = AppDatabase(NativeDatabase.memory());

    await tester.pumpWidget(
      ProviderScope(
        overrides: [databaseProvider.overrideWithValue(db)],
        child: MaterialApp(
          locale: const Locale('en'),
          supportedLocales: AppLocalizations.supportedLocales,
          localizationsDelegates: AppLocalizations.localizationsDelegates,
          theme: AppTheme.lightTheme,
          home: const PosShell(),
        ),
      ),
    );
    // Bounded pumps: the chart and progress widgets animate, so pumpAndSettle
    // can wait for the full test timeout.
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 400));
    expect(tester.takeException(), isNull);
    expect(tester.getTopLeft(find.text('Home').last).dy, greaterThan(750));

    for (final tab in ['History', 'Inventory', 'More', 'Home']) {
      await tester.tap(find.text(tab).last);
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 400));
      expect(tester.takeException(), isNull, reason: 'tab $tab threw');
    }

    for (final label in ['Home', 'History', 'Inventory', 'More']) {
      final semantics = find.byWidgetPredicate(
        (w) => w is Semantics && w.properties.label == label,
      );
      expect(
        find.descendant(of: semantics, matching: find.byType(GestureDetector)),
        findsOneWidget,
        reason: label,
      );
      expect(
        find.descendant(of: semantics, matching: find.byType(InkWell)),
        findsNothing,
        reason: label,
      );
    }

    // Centre FAB with an empty cart opens the catalog grid.
    await tester.tap(find.byIcon(Icons.add).last);
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 400));
    expect(tester.takeException(), isNull, reason: 'catalog threw');
    expect(find.text('Search product or SKU...'), findsOneWidget);

    // Unmount and flush drift's zero-duration stream-close timers, otherwise
    // the test binding reports a pending Timer after disposal.
    await tester.pumpWidget(const SizedBox());
    await tester.pump(const Duration(milliseconds: 10));
    await db.close();
  });

  testWidgets('Initial pairing sync shows skeleton cards instead of empty states', (tester) async {
    tester.view.physicalSize = const Size(390, 884);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);

    final db = AppDatabase(NativeDatabase.memory());

    Future<void> pumpView(Widget view) async {
      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            databaseProvider.overrideWithValue(db),
            initialSyncInProgressProvider.overrideWith(
              () => _SyncingNotifier(),
            ),
          ],
          child: MaterialApp(
            locale: const Locale('en'),
            supportedLocales: AppLocalizations.supportedLocales,
            localizationsDelegates: AppLocalizations.localizationsDelegates,
            theme: AppTheme.lightTheme,
            home: Scaffold(body: view),
          ),
        ),
      );
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 400));
      expect(tester.takeException(), isNull);
    }

    await pumpView(const HomeDashboardView());
    expect(find.byType(SkeletonBox), findsWidgets);
    expect(find.text('No low stock products.'), findsNothing);

    await pumpView(const HistoryView());
    expect(find.byType(SkeletonBox), findsWidgets);
    expect(find.text('No transactions yet.'), findsNothing);

    await pumpView(const InventoryView());
    expect(find.byType(SkeletonBox), findsWidgets);
    expect(find.text('No products yet.'), findsNothing);

    await pumpView(const PosCatalogView());
    expect(find.byType(SkeletonBox), findsWidgets);
    expect(find.text('No products in local database yet.'), findsNothing);

    await tester.pumpWidget(const SizedBox());
    await tester.pump(const Duration(milliseconds: 10));
    await db.close();
  });

  testWidgets('Leaving add screen with basket items asks for confirmation', (tester) async {
    tester.view.physicalSize = const Size(390, 884);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);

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
          home: const PosShell(),
        ),
      ),
    );
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 400));
    expect(tester.takeException(), isNull);

    await tester.tap(find.byIcon(Icons.add).last);
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 400));
    expect(find.text('Search product or SKU...'), findsOneWidget);

    final cardAdd = find
        .descendant(
          of: find.byType(GridView),
          matching: find.byIcon(Icons.add),
        )
        .first;
    await tester.tap(cardAdd);
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 400));

    bool historySelected() => find
        .byWidgetPredicate(
          (w) => w is Semantics && w.properties.label == 'History' && w.properties.selected == true,
        )
        .evaluate()
        .isNotEmpty;

    await tester.tap(find.text('History').last);
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 300));
    expect(find.text('Tinggalkan Screen Tambah Item?'), findsOneWidget);
    expect(historySelected(), isFalse);

    await tester.tap(find.text('Batal'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 300));
    expect(find.text('Tinggalkan Screen Tambah Item?'), findsNothing);
    expect(find.text('Search product or SKU...'), findsOneWidget);

    await tester.tap(find.text('History').last);
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 300));
    await tester.tap(find.text('Lanjutkan'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 400));
    expect(find.text('Tinggalkan Screen Tambah Item?'), findsNothing);
    expect(historySelected(), isTrue);

    await tester.pumpWidget(const SizedBox());
    await tester.pump(const Duration(milliseconds: 10));
    await db.close();
  });

  testWidgets('Team Mode renders RefreshIndicator on Home, History, and Catalog views', (tester) async {
    final db = AppDatabase(NativeDatabase.memory());

    for (final screen in const <Widget>[
      HomeDashboardView(),
      HistoryView(),
      PosCatalogView(),
    ]) {
      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            databaseProvider.overrideWithValue(db),
            initialAppModeProvider.overrideWithValue('team'),
            initialStoreInfoProvider.overrideWithValue({
              'id': 'store-1',
              'name': 'Outlet Utama',
              'company_name': 'Chryspar',
            }),
          ],
          child: MaterialApp(
            locale: const Locale('en'),
            supportedLocales: AppLocalizations.supportedLocales,
            localizationsDelegates: AppLocalizations.localizationsDelegates,
            theme: AppTheme.lightTheme,
            home: Scaffold(body: screen),
          ),
        ),
      );
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 200));
      expect(find.byType(RefreshIndicator), findsOneWidget);
    }

    await tester.pumpWidget(const SizedBox());
    await tester.pump(const Duration(milliseconds: 10));
    await db.close();
  });

  testWidgets('showAdaptiveSheet opens bottom sheet on phone and right-side drawer on tablet', (tester) async {
    final db = AppDatabase(NativeDatabase.memory());

    tester.view.physicalSize = const Size(390, 884);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);

    await tester.pumpWidget(
      ProviderScope(
        overrides: [databaseProvider.overrideWithValue(db)],
        child: MaterialApp(
          locale: const Locale('id'),
          supportedLocales: AppLocalizations.supportedLocales,
          localizationsDelegates: AppLocalizations.localizationsDelegates,
          theme: AppTheme.lightTheme,
          home: Scaffold(
            body: Builder(
              builder: (ctx) => ElevatedButton(
                onPressed: () => showAdaptiveSheet(
                  context: ctx,
                  builder: (_) => const ShiftModal(isOpening: false),
                ),
                child: const Text('Open'),
              ),
            ),
          ),
        ),
      ),
    );
    await tester.tap(find.text('Open'));
    await tester.pumpAndSettle();
    expect(tester.getTopLeft(find.byType(ShiftModal)).dy, greaterThan(150));

    await tester.tap(find.byIcon(Icons.close));
    await tester.pumpAndSettle();

    tester.view.physicalSize = const Size(1024, 768);
    await tester.pump();
    await tester.tap(find.text('Open'));
    await tester.pumpAndSettle();
    final tabletTopLeft = tester.getTopLeft(find.byType(ShiftModal));
    expect(tabletTopLeft.dx, greaterThanOrEqualTo(500));
    expect(tabletTopLeft.dy, equals(0));

    await tester.pumpWidget(const SizedBox());
    await tester.pump(const Duration(milliseconds: 10));
    await db.close();
  });
}
