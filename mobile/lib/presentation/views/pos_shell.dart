import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/l10n/l10n_ext.dart';
import '../../core/theme/app_theme.dart';
import '../../core/utils/responsive.dart';
import '../../data/local/database.dart';
import '../providers/app_providers.dart';
import 'basket_view.dart';
import 'history_view.dart';
import 'home_dashboard_view.dart';
import 'inventory_view.dart';
import 'more_view.dart';
import 'pos_catalog_view.dart';

class PosShell extends ConsumerStatefulWidget {
  const PosShell({super.key});

  @override
  ConsumerState<PosShell> createState() => _PosShellState();
}

class _PosShellState extends ConsumerState<PosShell> with WidgetsBindingObserver {
  int _index = 0;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    final identity = ref.read(terminalIdentityProvider);
    if (identity.isSolo) return;

    if (state == AppLifecycleState.resumed) {
      _syncOnResume(identity.storeId ?? '');
    } else if (state == AppLifecycleState.paused) {
      ref.read(syncWorkerProvider).flushOutbox();
    }
  }

  Future<void> _syncOnResume(String storeId) async {
    try {
      await ref.read(syncWorkerProvider).flushOutbox();
      final cashier = ref.read(cashierProvider);
      final pinSecurity = ref.read(pinSecurityProvider);
      final token = (cashier.token != null && cashier.token!.isNotEmpty)
          ? cashier.token!
          : ((await pinSecurity.getDeviceToken()) ?? '');
      if (token.isNotEmpty && storeId.isNotEmpty) {
        final catalogRepo = ref.read(catalogRepositoryProvider);
        await catalogRepo.refreshCatalogFromServer(token: token, storeId: storeId);
        await catalogRepo.refreshInventoryStockFromServer(token: token, storeId: storeId);
      }
      await ref.read(activeShiftProvider.notifier).refreshActiveShift();
    } catch (_) {}
  }

  Future<void> _handleRootPop() async {
    final identity = ref.read(terminalIdentityProvider);
    if (!identity.isSolo) {
      final pending = await ref.read(databaseProvider).getPendingOutbox();
      if (pending.isNotEmpty) {
        if (!mounted) return;
        await showDialog<void>(
          context: context,
          builder: (dialogContext) => AlertDialog(
            title: const Text('Data Belum Tersinkronisasi'),
            content: Text(
              'Masih ada ${pending.length} data transaksi/shift yang belum tersinkronisasi ke server.',
            ),
            actions: [
              TextButton(
                onPressed: () {
                  Navigator.of(dialogContext).pop();
                  SystemNavigator.pop();
                },
                child: const Text('Tetap Keluar'),
              ),
              FilledButton(
                onPressed: () async {
                  Navigator.of(dialogContext).pop();
                  await ref.read(syncWorkerProvider).flushOutbox();
                  SystemNavigator.pop();
                },
                child: const Text('Sync & Keluar'),
              ),
            ],
          ),
        );
        return;
      }
    }
    SystemNavigator.pop();
  }

  void _openBasket(int catalogIndex) {
    final cart = ref.read(cartProvider);
    if (cart.isEmpty) {
      setState(() => _index = catalogIndex);
      return;
    }
    Navigator.of(context).push(
      MaterialPageRoute(builder: (_) => const BasketView()),
    );
  }

  @override
  Widget build(BuildContext context) {
    final cartCount = ref.watch(cartProvider).length;
    final db = ref.watch(databaseProvider);
    final shouldInterceptExit = !kIsWeb && defaultTargetPlatform == TargetPlatform.android;
    const catalogIndex = 4;
    const moreIndex = 3;
    final pages = [
      HomeDashboardView(
        onOpenInventory: () => setState(() => _index = 2),
        onOpenHistory: () => setState(() => _index = 1),
      ),
      const HistoryView(),
      const InventoryView(),
      const MoreView(),
      const PosCatalogView(),
    ];

    final isTablet = Responsive.isTablet(context);
    final isWideTablet = Responsive.isWideTablet(context);
    final railIndex = switch (_index) {
      0 => 0,
      4 => 1,
      1 => 2,
      2 => 3,
      _ => 4,
    };

    return PopScope(
      canPop: !shouldInterceptExit,
      onPopInvokedWithResult: (didPop, result) async {
        if (didPop) return;
        await _handleRootPop();
      },
      child: Scaffold(
        backgroundColor: AppTheme.canvas,
        body: SafeArea(
          bottom: false,
          child: isTablet
              ? StreamBuilder<List<LocalProduct>>(
                  stream: db.watchLowStock(5),
                  builder: (context, snapshot) {
                    final lowStockCount = snapshot.data?.length ?? 0;
                    return Row(
                      children: [
                        NavigationRail(
                          backgroundColor: AppTheme.surface,
                          selectedIndex: railIndex,
                          labelType: NavigationRailLabelType.all,
                          indicatorColor: AppTheme.ink.withValues(alpha: 0.1),
                          selectedIconTheme: const IconThemeData(color: AppTheme.ink),
                          unselectedIconTheme: const IconThemeData(color: AppTheme.inkMuted),
                          selectedLabelTextStyle: AppTheme.label.copyWith(color: AppTheme.ink, fontSize: 11),
                          unselectedLabelTextStyle: AppTheme.label.copyWith(color: AppTheme.inkMuted, fontSize: 11),
                          onDestinationSelected: (idx) {
                            final mapped = switch (idx) {
                              0 => 0,
                              1 => catalogIndex,
                              2 => 1,
                              3 => 2,
                              _ => moreIndex,
                            };
                            setState(() => _index = mapped);
                          },
                          destinations: [
                            NavigationRailDestination(
                              icon: const Icon(Icons.home_outlined),
                              selectedIcon: const Icon(Icons.home),
                              label: Text(context.l10n.navHome),
                            ),
                            NavigationRailDestination(
                              icon: Badge(
                                isLabelVisible: !isWideTablet && cartCount > 0,
                                label: Text('$cartCount'),
                                backgroundColor: AppTheme.success,
                                child: const Icon(Icons.point_of_sale_outlined),
                              ),
                              selectedIcon: Badge(
                                isLabelVisible: !isWideTablet && cartCount > 0,
                                label: Text('$cartCount'),
                                backgroundColor: AppTheme.success,
                                child: const Icon(Icons.point_of_sale),
                              ),
                              label: Text(context.l10n.navCashier),
                            ),
                            NavigationRailDestination(
                              icon: const Icon(Icons.receipt_long_outlined),
                              selectedIcon: const Icon(Icons.receipt_long),
                              label: Text(context.l10n.navHistory),
                            ),
                            NavigationRailDestination(
                              icon: Badge(
                                isLabelVisible: lowStockCount > 0,
                                label: Text(lowStockCount > 9 ? '9+' : '$lowStockCount'),
                                backgroundColor: AppTheme.danger,
                                child: const Icon(Icons.inventory_2_outlined),
                              ),
                              selectedIcon: Badge(
                                isLabelVisible: lowStockCount > 0,
                                label: Text(lowStockCount > 9 ? '9+' : '$lowStockCount'),
                                backgroundColor: AppTheme.danger,
                                child: const Icon(Icons.inventory_2),
                              ),
                              label: Text(context.l10n.navInventory),
                            ),
                            NavigationRailDestination(
                              icon: const Icon(Icons.more_horiz),
                              label: Text(context.l10n.navMore),
                            ),
                          ],
                          trailing: !isWideTablet
                              ? Expanded(
                                  child: Align(
                                    alignment: Alignment.bottomCenter,
                                    child: Padding(
                                      padding: const EdgeInsets.only(bottom: 16),
                                      child: FloatingActionButton(
                                        heroTag: 'tablet_basket_fab',
                                        backgroundColor: AppTheme.ink,
                                        foregroundColor: Colors.white,
                                        onPressed: () => _openBasket(catalogIndex),
                                        child: Badge(
                                          isLabelVisible: cartCount > 0,
                                          label: Text('$cartCount'),
                                          backgroundColor: AppTheme.success,
                                          child: Icon(
                                            cartCount > 0 ? Icons.shopping_basket_outlined : Icons.add,
                                          ),
                                        ),
                                      ),
                                    ),
                                  ),
                                )
                              : null,
                        ),
                        const VerticalDivider(width: 1, thickness: 1, color: AppTheme.border),
                        Expanded(
                          child: isWideTablet && _index == catalogIndex
                              ? const Row(
                                  children: [
                                    Expanded(flex: 3, child: PosCatalogView()),
                                    VerticalDivider(width: 1, thickness: 1, color: AppTheme.border),
                                    SizedBox(width: 370, child: BasketView(embedded: true)),
                                  ],
                                )
                              : IndexedStack(index: _index, children: pages),
                        ),
                      ],
                    );
                  },
                )
              : IndexedStack(index: _index, children: pages),
        ),
        bottomNavigationBar: isTablet
            ? null
            : SafeArea(
          top: false,
          child: SizedBox(
            height: 64,
            child: StreamBuilder<List<LocalProduct>>(
              stream: db.watchLowStock(5),
              builder: (context, snapshot) {
                final lowStockCount = snapshot.data?.length ?? 0;
                return Stack(
                  clipBehavior: Clip.none,
                  alignment: Alignment.topCenter,
                  children: [
                    Container(
                      height: 64,
                      decoration: const BoxDecoration(
                        color: AppTheme.surface,
                        border: Border(top: BorderSide(color: AppTheme.border)),
                      ),
                      child: Row(
                        children: [
                          _NavItem(icon: Icons.home_outlined, selectedIcon: Icons.home, label: context.l10n.navHome, selected: _index == 0, onTap: () => setState(() => _index = 0)),
                          _NavItem(icon: Icons.receipt_long_outlined, selectedIcon: Icons.receipt_long, label: context.l10n.navHistory, selected: _index == 1, onTap: () => setState(() => _index = 1)),
                          const SizedBox(width: 76),
                          _NavItem(
                            icon: Icons.inventory_2_outlined,
                            selectedIcon: Icons.inventory_2,
                            label: context.l10n.navInventory,
                            selected: _index == 2,
                            badgeCount: lowStockCount,
                            onTap: () => setState(() => _index = 2),
                          ),
                          _NavItem(icon: Icons.more_horiz, label: context.l10n.navMore, selected: _index == moreIndex, onTap: () => setState(() => _index = moreIndex)),
                        ],
                      ),
                    ),
                    Positioned(
                      top: -14,
                      child: Semantics(
                        button: true,
                        label: cartCount > 0
                            ? context.l10n.a11yOpenBasket(cartCount)
                            : context.l10n.a11yOpenCatalog,
                        child: Stack(
                          clipBehavior: Clip.none,
                          children: [
                            Material(
                              color: Colors.transparent,
                              shape: const CircleBorder(),
                              clipBehavior: Clip.antiAlias,
                              child: InkWell(
                                onTap: () => _openBasket(catalogIndex),
                                child: Container(
                                  width: 60,
                                  height: 60,
                                  decoration: BoxDecoration(
                                    color: AppTheme.ink,
                                    shape: BoxShape.circle,
                                    border: Border.all(color: AppTheme.canvas, width: 3),
                                  ),
                                  child: Icon(
                                    cartCount > 0 ? Icons.shopping_basket_outlined : Icons.add,
                                    color: Colors.white,
                                  ),
                                ),
                              ),
                            ),
                            if (cartCount > 0)
                              Positioned(
                                top: -2,
                                right: -2,
                                child: IgnorePointer(
                                  child: Container(
                                    width: 22,
                                    height: 22,
                                    alignment: Alignment.center,
                                    decoration: BoxDecoration(
                                      color: AppTheme.success,
                                      shape: BoxShape.circle,
                                      border: Border.all(color: AppTheme.canvas, width: 2),
                                    ),
                                    child: Text(
                                      cartCount > 99 ? '99+' : '$cartCount',
                                      style: AppTheme.label.copyWith(color: Colors.white, fontSize: 10),
                                    ),
                                  ),
                                ),
                              ),
                          ],
                        ),
                      ),
                    ),
                  ],
                );
              },
            ),
          ),
        ),
      ),
    );
  }
}

class _NavItem extends StatelessWidget {
  const _NavItem({
    required this.icon,
    required this.label,
    required this.selected,
    required this.onTap,
    this.selectedIcon,
    this.badgeCount = 0,
  });

  final IconData icon;
  final IconData? selectedIcon;
  final String label;
  final bool selected;
  final VoidCallback onTap;
  final int badgeCount;

  @override
  Widget build(BuildContext context) {
    final color = selected ? AppTheme.ink : AppTheme.inkMuted;
    return Expanded(
      child: Semantics(
        button: true,
        selected: selected,
        label: label,
        child: InkWell(
          onTap: onTap,
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            mainAxisSize: MainAxisSize.min,
            children: [
            Stack(
              clipBehavior: Clip.none,
              children: [
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 3),
                  decoration: BoxDecoration(
                    color: selected ? AppTheme.fill : Colors.transparent,
                    borderRadius: BorderRadius.circular(999),
                  ),
                  child: Icon(
                    selected && selectedIcon != null ? selectedIcon : icon,
                    size: 22,
                    color: color,
                  ),
                ),
                if (badgeCount > 0)
                  Positioned(
                    top: -4,
                    right: -8,
                    child: Container(
                      padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 1),
                      constraints: const BoxConstraints(minWidth: 16, minHeight: 16),
                      alignment: Alignment.center,
                      decoration: BoxDecoration(
                        color: AppTheme.danger,
                        borderRadius: BorderRadius.circular(999),
                        border: Border.all(color: AppTheme.surface, width: 1.5),
                      ),
                      child: Text(
                        badgeCount > 99 ? '99+' : '$badgeCount',
                        style: AppTheme.label.copyWith(
                          color: Colors.white,
                          fontSize: 9,
                          height: 1.1,
                        ),
                      ),
                    ),
                  ),
              ],
            ),
            const SizedBox(height: 3),
            Flexible(
              child: Text(
                label,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: AppTheme.label.copyWith(
                  color: color,
                  fontWeight: selected ? FontWeight.w700 : FontWeight.w500,
                ),
              ),
            ),
          ],
        ),
        ),
      ),
    );
  }
}
