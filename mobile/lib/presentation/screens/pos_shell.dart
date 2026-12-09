import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/auth/roles.dart';
import '../../core/theme/app_theme.dart';
import '../providers/app_providers.dart';
import 'basket_screen.dart';
import 'history_screen.dart';
import 'home_dashboard_screen.dart';
import 'inventory_screen.dart';
import 'more_screen.dart';
import 'owner_analytics_screen.dart';
import 'pos_catalog_screen.dart';

/// Portrait POS shell: Home / History / Inventory / More with a docked basket FAB.
/// Owners and managers get an extra Back-Office destination before More.
class PosShell extends ConsumerStatefulWidget {
  const PosShell({super.key});

  @override
  ConsumerState<PosShell> createState() => _PosShellState();
}

class _PosShellState extends ConsumerState<PosShell> {
  int _index = 0;

  void _openBasket(int catalogIndex) {
    final cart = ref.read(cartProvider);
    if (cart.isEmpty) {
      setState(() => _index = catalogIndex);
      return;
    }
    Navigator.of(context).push(
      MaterialPageRoute(builder: (_) => const BasketScreen()),
    );
  }

  @override
  Widget build(BuildContext context) {
    final cartCount = ref.watch(cartProvider).length;
    final isManager = isManagerRole(ref.watch(cashierProvider).role);
    final catalogIndex = isManager ? 5 : 4;
    final moreIndex = isManager ? 4 : 3;
    final pages = [
      HomeDashboardScreen(
        onOpenInventory: () => setState(() => _index = 2),
        onOpenHistory: () => setState(() => _index = 1),
      ),
      const HistoryScreen(),
      const InventoryScreen(),
      if (isManager) const OwnerAnalyticsScreen(),
      const MoreScreen(),
      const PosCatalogScreen(),
    ];

    return Scaffold(
      backgroundColor: AppTheme.canvas,
      body: SafeArea(
        bottom: false,
        child: IndexedStack(index: _index, children: pages),
      ),
      bottomNavigationBar: SafeArea(
        top: false,
        child: SizedBox(
          height: 64,
          child: Stack(
            clipBehavior: Clip.none,
            alignment: Alignment.topCenter,
            children: [
              Positioned.fill(
                child: Container(
                  decoration: const BoxDecoration(
                    color: AppTheme.surface,
                    border: Border(top: BorderSide(color: AppTheme.border)),
                  ),
                  child: Row(
                    children: [
                      _NavItem(icon: Icons.home_outlined, label: 'Home', selected: _index == 0, onTap: () => setState(() => _index = 0)),
                      _NavItem(icon: Icons.receipt_long_outlined, label: 'History', selected: _index == 1, onTap: () => setState(() => _index = 1)),
                      const SizedBox(width: 76),
                      _NavItem(icon: Icons.inventory_2_outlined, label: 'Inventory', selected: _index == 2, onTap: () => setState(() => _index = 2)),
                      if (isManager)
                        _NavItem(
                          icon: Icons.bar_chart_outlined,
                          label: 'Reports',
                          selected: _index == 3,
                          onTap: () => setState(() => _index = 3),
                        ),
                      _NavItem(icon: Icons.more_horiz, label: 'More', selected: _index == moreIndex, onTap: () => setState(() => _index = moreIndex)),
                    ],
                  ),
                ),
              ),
              Positioned(
                top: -14,
                child: GestureDetector(
                  onTap: () => _openBasket(catalogIndex),
                  child: Stack(
                    clipBehavior: Clip.none,
                    children: [
                      Container(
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
                      if (cartCount > 0)
                        Positioned(
                          top: 0,
                          right: 0,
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
                              '$cartCount',
                              style: AppTheme.label.copyWith(color: Colors.white, fontSize: 10),
                            ),
                          ),
                        ),
                    ],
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

class _NavItem extends StatelessWidget {
  const _NavItem({required this.icon, required this.label, required this.selected, required this.onTap});

  final IconData icon;
  final String label;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final color = selected ? AppTheme.ink : AppTheme.inkMuted;
    return Expanded(
      child: InkWell(
        onTap: onTap,
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Icon(icon, size: 22, color: color),
            const SizedBox(height: 3),
            Text(label, style: AppTheme.label.copyWith(color: color)),
          ],
        ),
      ),
    );
  }
}
