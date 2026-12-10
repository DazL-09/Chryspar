import 'package:chryspar_mobile/core/theme/app_theme.dart';
import 'package:chryspar_mobile/data/local/database.dart';
import 'package:chryspar_mobile/l10n/app_localizations.dart';
import 'package:chryspar_mobile/presentation/providers/app_providers.dart';
import 'package:chryspar_mobile/presentation/screens/history_screen.dart';
import 'package:chryspar_mobile/presentation/screens/home_dashboard_screen.dart';
import 'package:chryspar_mobile/presentation/screens/pos_catalog_screen.dart';
import 'package:chryspar_mobile/presentation/screens/pos_shell.dart';
import 'package:drift/native.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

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

  testWidgets('Team Mode renders RefreshIndicator on Home, History, and Catalog screens', (tester) async {
    final db = AppDatabase(NativeDatabase.memory());

    for (final screen in const <Widget>[
      HomeDashboardScreen(),
      HistoryScreen(),
      PosCatalogScreen(),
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
}
