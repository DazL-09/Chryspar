import 'package:fl_chart/fl_chart.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';

import '../../core/l10n/l10n_ext.dart';
import '../../core/theme/app_theme.dart';
import '../../core/utils/currency_formatter.dart';
import '../../core/utils/responsive.dart';
import '../providers/app_providers.dart';
import '../viewmodels/home_viewmodel.dart';
import '../widgets/app_ui.dart';
import 'shift_modal.dart';

class HomeDashboardView extends ConsumerWidget {
  const HomeDashboardView({
    super.key,
    this.onOpenInventory,
    this.onOpenHistory,
  });

  final VoidCallback? onOpenInventory;
  final VoidCallback? onOpenHistory;

  Future<void> _refreshData(BuildContext context, WidgetRef ref) async {
    try {
      final msg = await ref.read(homeViewModelProvider.notifier).refresh();
      if (!context.mounted) return;
      showAppSnackBar(context, msg);
    } catch (e) {
      if (context.mounted) {
        showAppSnackBar(context, 'Gagal menyinkronkan data: $e');
      }
    }
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final cashier = ref.watch(cashierProvider);
    final activeShift = ref.watch(activeShiftProvider);
    final identity = ref.watch(terminalIdentityProvider);
    final isSolo = identity.isSolo;
    final ordersAsync = ref.watch(allOrdersProvider);
    final lowStockAsync = ref.watch(homeLowStockProvider);
    final initialSyncInProgress = ref.watch(initialSyncInProgressProvider);
    final today = DateTime.now();

    final orders = ordersAsync.value ?? [];
    final isInitialLoading =
        (ordersAsync.isLoading && ordersAsync.value == null) ||
        (initialSyncInProgress && orders.isEmpty);
    final todayOrders = orders
        .where((o) => _isSameDay(o.createdAt, today))
        .toList();
    final cash = todayOrders
        .where((o) => o.paymentMethod == 'CASH')
        .fold<BigInt>(BigInt.zero, (sum, o) => sum + o.totalAmount);
    final transfer = todayOrders
        .where((o) => o.paymentMethod != 'CASH')
        .fold<BigInt>(BigInt.zero, (sum, o) => sum + o.totalAmount);
    final week = List.generate(7, (i) {
      final day = today.subtract(Duration(days: 6 - i));
      final total = orders
          .where((o) => _isSameDay(o.createdAt, day))
          .fold<BigInt>(BigInt.zero, (sum, o) => sum + o.totalAmount);
      return total;
    });
    final weekTotal = week.fold<BigInt>(BigInt.zero, (sum, v) => sum + v);

    final isWide = Responsive.isWideTablet(context);

    final products = lowStockAsync.value ?? [];
    final lowStockSection = Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 16),
          child: SectionTitleRow(
            title: l10n.homeLowStockTitle,
            actionLabel: l10n.homeViewAll,
            onAction: onOpenInventory,
          ),
        ),
        const SizedBox(height: 12),
        if ((lowStockAsync.isLoading && lowStockAsync.value == null) ||
            (initialSyncInProgress && products.isEmpty))
          LayoutBuilder(
            builder: (context, constraints) {
              final cols = Responsive.gridColumns(constraints.maxWidth);
              return GridView.builder(
                shrinkWrap: true,
                physics: const NeverScrollableScrollPhysics(),
                padding: const EdgeInsets.symmetric(horizontal: 16),
                gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(
                  crossAxisCount: cols,
                  mainAxisExtent: 196,
                  crossAxisSpacing: 12,
                  mainAxisSpacing: 12,
                ),
                itemCount: cols,
                itemBuilder: (context, index) => FadeIn(
                  index: index,
                  child: Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 10,
                      vertical: 8,
                    ),
                    decoration: BoxDecoration(
                      color: AppTheme.surface,
                      borderRadius: BorderRadius.circular(12),
                      border: Border.all(color: AppTheme.warn, width: 1.5),
                    ),
                    child: const Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        Expanded(child: SkeletonBox(radius: AppTheme.radiusSm)),
                        SizedBox(height: 10),
                        Align(
                          alignment: Alignment.centerLeft,
                          child: FractionallySizedBox(
                            widthFactor: 0.65,
                            child: SkeletonBox(height: 13),
                          ),
                        ),
                        SizedBox(height: 8),
                        Align(
                          alignment: Alignment.centerLeft,
                          child: FractionallySizedBox(
                            widthFactor: 0.4,
                            child: SkeletonBox(height: 12),
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              );
            },
          )
        else if (products.isEmpty)
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 16),
            child: EmptyState(
              message: l10n.homeNoLowStock,
              icon: Icons.inventory_outlined,
            ),
          )
        else
          LayoutBuilder(
            builder: (context, constraints) => GridView.builder(
              shrinkWrap: true,
              physics: const NeverScrollableScrollPhysics(),
              padding: const EdgeInsets.symmetric(horizontal: 16),
              gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(
                crossAxisCount: Responsive.gridColumns(constraints.maxWidth),
                mainAxisExtent: 196,
                crossAxisSpacing: 12,
                mainAxisSpacing: 12,
              ),
              itemCount: products.length,
              itemBuilder: (context, index) {
                final product = products[index];
                return FadeIn(
                  index: index,
                  child: PressableScale(
                    child: GestureDetector(
                      onTap: onOpenInventory,
                      child: Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 10,
                        vertical: 8,
                      ),
                      decoration: BoxDecoration(
                        color: AppTheme.surface,
                        borderRadius: BorderRadius.circular(12),
                        border: Border.all(color: AppTheme.warn, width: 1.5),
                      ),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          Expanded(
                            child: ProductVisual(
                              name: product.name,
                              lowStock: true,
                              imageUrl: product.imageUrl,
                            ),
                          ),
                          const SizedBox(height: 10),
                          Text(
                            product.name,
                            maxLines: 2,
                            overflow: TextOverflow.ellipsis,
                            style: AppTheme.row.copyWith(
                              fontSize: 13,
                              fontWeight: FontWeight.w600,
                            ),
                          ),
                          const SizedBox(height: 8),
                          Text(
                            l10n.inventoryOnlyLeft(product.currentStock),
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: AppTheme.meta.copyWith(color: AppTheme.warn),
                          ),
                        ],
                      ),
                    ),
                  ),
                ),
                );
              },
            ),
          ),
      ],
    );

    final salesTrendSection = Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 16),
          child: SectionTitleRow(
            title: l10n.homeSevenDaysSales,
            actionLabel: l10n.homeViewAll,
            onAction: onOpenHistory,
          ),
        ),
        const SizedBox(height: 12),
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 0, 16, 24),
          child: Container(
            padding: const EdgeInsets.all(16),
            decoration: AppTheme.card(),
            child: Column(
              children: [
                Row(
                  children: [
                    Expanded(
                      child: Text(l10n.homeWeeklyRevenue, style: AppTheme.meta),
                    ),
                    if (isInitialLoading)
                      const SkeletonBox(width: 84, height: 18)
                    else
                      Text(
                        CurrencyFormatter.formatBigInt(weekTotal),
                        style: AppTheme.row,
                      ),
                  ],
                ),
                const SizedBox(height: 20),
                if (isInitialLoading)
                  const SkeletonBox(height: 142, radius: AppTheme.radiusMd)
                else
                  SizedBox(
                    height: 142,
                    child: _WeekChart(week: week, today: today),
                  ),
              ],
            ),
          ),
        ),
      ],
    );

    final listView = ListView(
      physics: isSolo ? null : const AlwaysScrollableScrollPhysics(),
      padding: EdgeInsets.zero,
      children: [
        Container(
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 44),
          decoration: const BoxDecoration(
            color: AppTheme.ink,
            borderRadius: BorderRadius.vertical(
              bottom: Radius.circular(AppTheme.radiusSheet),
            ),
          ),
          child: Column(
            children: [
              Row(
                children: [
                  Container(
                    width: 52,
                    height: 52,
                    decoration: const BoxDecoration(
                      shape: BoxShape.circle,
                      color: AppTheme.inkBorder,
                    ),
                    child: (identity.companyLogoUrl?.trim().isNotEmpty ?? false)
                        ? ClipOval(
                            child: Image.network(
                              identity.companyLogoUrl!,
                              width: 52,
                              height: 52,
                              fit: BoxFit.cover,
                              errorBuilder: (_, _, _) => const Icon(
                                Icons.store_outlined,
                                size: 26,
                                color: Colors.white,
                              ),
                            ),
                          )
                        : const Icon(
                            Icons.store_outlined,
                            size: 26,
                            color: Colors.white,
                          ),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          identity.outletLabel.toUpperCase(),
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: AppTheme.pageTitle.copyWith(
                            color: Colors.white,
                          ),
                        ),
                        const SizedBox(height: 2),
                        Text(
                          identity.companyLabel.toUpperCase(),
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: AppTheme.label.copyWith(
                            color: AppTheme.inkSubtle,
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 16),
              Row(
                children: [
                  Expanded(
                    child: Container(
                      height: 48,
                      alignment: Alignment.center,
                      decoration: BoxDecoration(
                        color: AppTheme.inkBorder,
                        borderRadius: BorderRadius.circular(999),
                        border: Border.all(color: AppTheme.inkBorder),
                      ),
                      child: Row(
                        mainAxisAlignment: MainAxisAlignment.center,
                        children: [
                          const Icon(
                            Icons.calendar_today_outlined,
                            size: 16,
                            color: Colors.white,
                          ),
                          const SizedBox(width: 8),
                          Text(
                            DateFormat('yyyy/MM/dd').format(today),
                            style: AppTheme.row.copyWith(color: Colors.white),
                          ),
                        ],
                      ),
                    ),
                  ),
                ],
              ),
            ],
          ),
        ),
        Transform.translate(
          offset: const Offset(0, -28),
          child: ResponsiveCenter(
            maxWidth: 720,
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 16),
              child: Container(
                decoration: AppTheme.card(),
                clipBehavior: Clip.antiAlias,
                child: Row(
                  children: [
                    Expanded(
                      child: _PaymentStat(
                        icon: Icons.payments_outlined,
                        label: l10n.homeCashLabel,
                        value: CurrencyFormatter.formatBigInt(cash),
                        loading: isInitialLoading,
                      ),
                    ),
                    Container(width: 1, height: 80, color: AppTheme.border),
                    Expanded(
                      child: _PaymentStat(
                        icon: Icons.qr_code_2,
                        label: 'Transfer',
                        value: CurrencyFormatter.formatBigInt(transfer),
                        loading: isInitialLoading,
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
        if (activeShift != null &&
            cashier.id != null &&
            cashier.id!.isNotEmpty &&
            activeShift.userId != cashier.id)
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
            child: Container(
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
              decoration: BoxDecoration(
                color: AppTheme.warnSoft,
                borderRadius: BorderRadius.circular(AppTheme.radiusMd),
                border: Border.all(
                  color: AppTheme.warn.withValues(alpha: 0.45),
                ),
              ),
              child: Row(
                children: [
                  const Icon(
                    Icons.warning_amber_rounded,
                    size: 18,
                    color: AppTheme.warn,
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Text(
                      'Shift aktif masih milik ${activeShift.cashierName} — tutup shift sebelum transaksi.',
                      style: AppTheme.label.copyWith(color: AppTheme.warn),
                    ),
                  ),
                  const SizedBox(width: 8),
                  TextButton(
                    onPressed: () {
                      showAdaptiveSheet(
                        context: context,
                        builder: (_) => const ShiftModal(isOpening: false),
                      );
                    },
                    child: const Text('Tutup Shift'),
                  ),
                ],
              ),
            ),
          ),
        if (isWide)
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Expanded(child: lowStockSection),
              Expanded(child: salesTrendSection),
            ],
          )
        else ...[
          lowStockSection,
          const SizedBox(height: 20),
          salesTrendSection,
        ],
      ],
    );
    if (isSolo) {
      return listView;
    }
    return PullSpaceRefreshIndicator(
      backgroundColor: AppTheme.ink,
      indicatorColor: Colors.white,
      onRefresh: () => _refreshData(context, ref),
      child: listView,
    );
  }

  static bool _isSameDay(DateTime a, DateTime b) =>
      a.year == b.year && a.month == b.month && a.day == b.day;
}

class _PaymentStat extends StatelessWidget {
  const _PaymentStat({
    required this.icon,
    required this.label,
    required this.value,
    this.loading = false,
  });

  final IconData icon;
  final String label;
  final String value;
  final bool loading;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Icon(icon, size: 18, color: AppTheme.inkMuted),
              const SizedBox(width: 6),
              Expanded(
                child: Text(
                  label,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: AppTheme.label.copyWith(color: AppTheme.inkMuted),
                ),
              ),
            ],
          ),
          const SizedBox(height: 8),
          if (loading)
            const Align(
              alignment: Alignment.centerLeft,
              child: SkeletonBox(
                width: 96,
                height: 24,
                radius: AppTheme.radiusMd,
              ),
            )
          else
            Text(
              value,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: AppTheme.stat,
            ),
        ],
      ),
    );
  }
}

class _WeekChart extends StatelessWidget {
  const _WeekChart({required this.week, required this.today});

  final List<BigInt> week;
  final DateTime today;

  String _compactAxis(double value) {
    if (value >= 1000000) {
      final scaled = value / 1000000;
      return '${scaled.toStringAsFixed(scaled % 1 == 0 ? 0 : 1)}jt';
    }
    if (value >= 1000) {
      final scaled = value / 1000;
      return '${scaled.toStringAsFixed(scaled % 1 == 0 ? 0 : 1)}rb';
    }
    return value.toInt().toString();
  }

  @override
  Widget build(BuildContext context) {
    final spots = [
      for (var i = 0; i < week.length; i++)
        FlSpot(i.toDouble(), week[i].toDouble()),
    ];
    final maxY = week.fold<double>(
      0,
      (m, v) => v.toDouble() > m ? v.toDouble() : m,
    );

    return LineChart(
      LineChartData(
        minX: 0,
        maxX: 6,
        minY: 0,
        maxY: maxY == 0 ? 1 : maxY * 1.2,
        gridData: FlGridData(
          show: true,
          drawVerticalLine: false,
          horizontalInterval: maxY == 0 ? 1 : maxY / 2,
          getDrawingHorizontalLine: (value) => FlLine(
            color: AppTheme.border.withValues(alpha: 0.45),
            strokeWidth: 1,
          ),
        ),
        titlesData: FlTitlesData(
          topTitles: const AxisTitles(
            sideTitles: SideTitles(showTitles: false),
          ),
          rightTitles: const AxisTitles(
            sideTitles: SideTitles(showTitles: false),
          ),
          leftTitles: AxisTitles(
            sideTitles: SideTitles(
              showTitles: true,
              reservedSize: 34,
              interval: maxY == 0 ? 1 : maxY / 2,
              getTitlesWidget: (value, meta) => Text(
                _compactAxis(value),
                style: AppTheme.meta.copyWith(
                  fontSize: 9,
                  color: AppTheme.inkSubtle,
                ),
              ),
            ),
          ),
          bottomTitles: AxisTitles(
            sideTitles: SideTitles(
              showTitles: true,
              reservedSize: 18,
              interval: 1,
              getTitlesWidget: (value, meta) {
                final index = value.toInt();
                if (index < 0 || index > 6) return const SizedBox.shrink();
                final date = today.subtract(Duration(days: 6 - index));
                return Text(
                  DateFormat('E').format(date),
                  style: AppTheme.label.copyWith(
                    fontSize: 10,
                    color: index == 6 ? AppTheme.ink : AppTheme.inkMuted,
                  ),
                );
              },
            ),
          ),
        ),
        borderData: FlBorderData(show: false),
        lineTouchData: const LineTouchData(enabled: false),
        lineBarsData: [
          LineChartBarData(
            spots: spots,
            isCurved: true,
            color: AppTheme.ink,
            barWidth: 2,
            belowBarData: BarAreaData(
              show: true,
              gradient: LinearGradient(
                begin: Alignment.topCenter,
                end: Alignment.bottomCenter,
                colors: [
                  AppTheme.ink.withValues(alpha: 0.16),
                  AppTheme.ink.withValues(alpha: 0),
                ],
              ),
            ),
            dotData: FlDotData(
              show: true,
              getDotPainter: (spot, percent, bar, index) => FlDotCirclePainter(
                radius: 4,
                color: index == spots.length - 1
                    ? AppTheme.ink
                    : AppTheme.surface,
                strokeWidth: 2,
                strokeColor: AppTheme.ink,
              ),
            ),
          ),
        ],
      ),
    );
  }
}
