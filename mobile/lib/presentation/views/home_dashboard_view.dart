import 'package:fl_chart/fl_chart.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';
import '../../core/l10n/l10n_ext.dart';
import '../../core/theme/app_theme.dart';
import '../../core/utils/currency_formatter.dart';
import '../../core/utils/responsive.dart';
import '../../data/local/database.dart';
import '../providers/app_providers.dart';
import '../widgets/app_ui.dart';
import 'shift_modal.dart';
import 'sync_status_sheet.dart';

class HomeDashboardScreen extends ConsumerWidget {
  const HomeDashboardScreen({super.key, this.onOpenInventory, this.onOpenHistory});

  final VoidCallback? onOpenInventory;
  final VoidCallback? onOpenHistory;

  Future<void> _refreshData(BuildContext context, WidgetRef ref) async {
    try {
      final result = await ref.read(syncWorkerProvider).flushOutbox();
      await ref.read(activeShiftProvider.notifier).refreshActiveShift();
      if (!context.mounted) return;
      if (!result.success) {
        final err = result.errorMessage ?? 'Sinkronisasi gagal.';
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(err)),
        );
        return;
      }
      final msg = result.processed > 0
          ? '${result.processed} data disinkronkan.'
          : 'Data sudah sinkron.';
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(msg)),
      );
    } catch (e) {
      if (context.mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Gagal menyinkronkan data: $e')),
        );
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
    final db = ref.watch(databaseProvider);
    final today = DateTime.now();

    return StreamBuilder<List<LocalOrder>>(
      stream: db.watchOrders(),
      builder: (context, orderSnapshot) {
        final orders = orderSnapshot.data ?? [];
        final todayOrders = orders.where((o) => _isSameDay(o.createdAt, today)).toList();
        final cash = todayOrders.where((o) => o.paymentMethod == 'CASH').fold<BigInt>(BigInt.zero, (sum, o) => sum + o.totalAmount);
        final transfer = todayOrders.where((o) => o.paymentMethod != 'CASH').fold<BigInt>(BigInt.zero, (sum, o) => sum + o.totalAmount);
        final week = List.generate(7, (i) {
          final day = today.subtract(Duration(days: 6 - i));
          final total = orders
              .where((o) => _isSameDay(o.createdAt, day))
              .fold<BigInt>(BigInt.zero, (sum, o) => sum + o.totalAmount);
          return total;
        });
        final weekTotal = week.fold<BigInt>(BigInt.zero, (sum, v) => sum + v);

        final isWide = Responsive.isWideTablet(context);

        final lowStockSection = StreamBuilder<List<LocalProduct>>(
          stream: db.watchLowStock(5),
          builder: (context, productSnapshot) {
            final products = productSnapshot.data ?? [];
            return Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                if (products.isNotEmpty)
                  Padding(
                    padding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
                    child: InkWell(
                      onTap: onOpenInventory,
                      borderRadius: BorderRadius.circular(AppTheme.radiusMd),
                      child: Container(
                        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
                        decoration: BoxDecoration(
                          color: AppTheme.warnSoft,
                          borderRadius: BorderRadius.circular(AppTheme.radiusMd),
                          border: Border.all(color: AppTheme.warn.withValues(alpha: 0.45)),
                        ),
                        child: Row(
                          children: [
                            const Icon(Icons.warning_amber_rounded, size: 18, color: AppTheme.warn),
                            const SizedBox(width: 8),
                            Expanded(
                              child: Text(
                                l10n.homeLowStockBanner(products.length),
                                style: AppTheme.label.copyWith(color: AppTheme.warn),
                              ),
                            ),
                            const Icon(Icons.chevron_right, size: 18, color: AppTheme.warn),
                          ],
                        ),
                      ),
                    ),
                  ),
                Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 16),
                  child: SectionTitleRow(
                    title: l10n.homeLowStockTitle,
                    actionLabel: l10n.homeViewAll,
                    onAction: onOpenInventory,
                  ),
                ),
                const SizedBox(height: 12),
                SizedBox(
                  height: MediaQuery.textScalerOf(context).scale(196).clamp(196, 280).toDouble(),
                  child: products.isEmpty
                      ? EmptyState(message: l10n.homeNoLowStock, icon: Icons.inventory_outlined)
                      : ListView.separated(
                          scrollDirection: Axis.horizontal,
                          padding: const EdgeInsets.symmetric(horizontal: 16),
                          itemCount: products.length,
                          separatorBuilder: (_, _) => const SizedBox(width: 12),
                          itemBuilder: (context, index) => _LowStockCard(product: products[index]),
                        ),
                ),
              ],
            );
          },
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
                        Expanded(child: Text(l10n.homeWeeklyRevenue, style: AppTheme.meta)),
                        Text(CurrencyFormatter.formatBigInt(weekTotal), style: AppTheme.row),
                      ],
                    ),
                    const SizedBox(height: 20),
                    SizedBox(height: 130, child: _WeekChart(week: week)),
                    const SizedBox(height: 12),
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        for (var i = 0; i < 7; i++)
                          Text(
                            DateFormat('E').format(today.subtract(Duration(days: 6 - i))),
                            style: AppTheme.label.copyWith(
                              color: i == 6 ? AppTheme.ink : AppTheme.inkMuted,
                            ),
                          ),
                      ],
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
                borderRadius: BorderRadius.vertical(bottom: Radius.circular(AppTheme.radiusSheet)),
              ),
              child: Column(
                children: [
                  Row(
                    children: [
                      const CircleAvatar(
                        radius: 26,
                        backgroundColor: AppTheme.inkBorder,
                        child: Icon(Icons.person_outline, color: Colors.white),
                      ),
                      const SizedBox(width: 12),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(l10n.homeGreeting, style: AppTheme.label.copyWith(color: AppTheme.inkSubtle)),
                            Text(
                              (cashier.name ?? 'Kasir').toUpperCase(),
                              style: AppTheme.pageTitle.copyWith(color: Colors.white),
                            ),
                            const SizedBox(height: 2),
                            Text(
                              '${identity.outletLabel} · ${identity.companyLabel}'.toUpperCase(),
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: AppTheme.label.copyWith(color: AppTheme.inkSubtle),
                            ),
                          ],
                        ),
                      ),
                      Container(
                        width: 48,
                        height: 48,
                        decoration: BoxDecoration(
                          color: AppTheme.inkBorder,
                          borderRadius: BorderRadius.circular(AppTheme.radiusMd),
                        ),
                        child: const Icon(Icons.notifications_none, color: Colors.white),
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
                              const Icon(Icons.calendar_today_outlined, size: 16, color: Colors.white),
                              const SizedBox(width: 8),
                              Text(
                                DateFormat('yyyy/MM/dd').format(today),
                                style: AppTheme.row.copyWith(color: Colors.white),
                              ),
                            ],
                          ),
                        ),
                      ),
                      if (!isSolo) ...[
                        const SizedBox(width: 10),
                        _SyncStatusPill(db: db),
                      ],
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
                          ),
                        ),
                        Container(width: 1, height: 80, color: AppTheme.border),
                        Expanded(
                          child: _PaymentStat(
                            icon: Icons.qr_code_2,
                            label: 'Transfer',
                            value: CurrencyFormatter.formatBigInt(transfer),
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
                    border: Border.all(color: AppTheme.warn.withValues(alpha: 0.45)),
                  ),
                  child: Row(
                    children: [
                      const Icon(Icons.warning_amber_rounded, size: 18, color: AppTheme.warn),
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
        return RefreshIndicator(
          onRefresh: () => _refreshData(context, ref),
          child: listView,
        );
      },
    );
  }

  static bool _isSameDay(DateTime a, DateTime b) =>
      a.year == b.year && a.month == b.month && a.day == b.day;
}

class _SyncStatusPill extends StatelessWidget {
  const _SyncStatusPill({required this.db});

  final AppDatabase db;

  @override
  Widget build(BuildContext context) {
    return StreamBuilder<List<SyncOutboxData>>(
      stream: db.select(db.syncOutbox).watch(),
      builder: (context, snapshot) {
        final rows = snapshot.data ?? [];
        final rejectedCount = rows.where((r) => r.status == 'REJECTED').length;
        final pendingCount = rows.where((r) => r.status == 'PENDING').length;

        final String label;
        final PillTone tone;
        if (rejectedCount > 0) {
          label = '$rejectedCount Rejected';
          tone = PillTone.danger;
        } else if (pendingCount > 0) {
          label = '$pendingCount Pending';
          tone = PillTone.warn;
        } else {
          label = 'Synced';
          tone = PillTone.success;
        }

        return GestureDetector(
          onTap: () => showAdaptiveSheet(
            context: context,
            builder: (_) => const SyncStatusSheet(),
          ),
          child: StatusPill(label: label, tone: tone),
        );
      },
    );
  }
}

class _PaymentStat extends StatelessWidget {
  const _PaymentStat({required this.icon, required this.label, required this.value});

  final IconData icon;
  final String label;
  final String value;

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
          Text(value, maxLines: 1, overflow: TextOverflow.ellipsis, style: AppTheme.stat),
        ],
      ),
    );
  }
}

class _LowStockCard extends StatelessWidget {
  const _LowStockCard({required this.product});

  final LocalProduct product;

  @override
  Widget build(BuildContext context) {
    return Container(
      width: 173,
      decoration: AppTheme.card(radius: AppTheme.radiusMd),
      clipBehavior: Clip.antiAlias,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Expanded(
            child: Container(
              color: AppTheme.fill,
              child: const Icon(Icons.local_cafe_outlined, color: AppTheme.inkSubtle, size: 28),
            ),
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(8, 8, 8, 6),
            child: Text(product.name, maxLines: 1, overflow: TextOverflow.ellipsis, style: AppTheme.row),
          ),
          Container(
            color: AppTheme.warnSoft,
            padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 8),
            child: Row(
              children: [
                const Icon(Icons.warning_amber_rounded, size: 16, color: AppTheme.warn),
                const SizedBox(width: 6),
                Expanded(
                  child: Text(
                    'Only ${product.currentStock} Left',
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: AppTheme.label.copyWith(color: AppTheme.warn),
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _WeekChart extends StatelessWidget {
  const _WeekChart({required this.week});

  final List<BigInt> week;

  @override
  Widget build(BuildContext context) {
    final spots = [
      for (var i = 0; i < week.length; i++) FlSpot(i.toDouble(), week[i].toDouble()),
    ];
    final maxY = week.fold<double>(0, (m, v) => v.toDouble() > m ? v.toDouble() : m);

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
          getDrawingHorizontalLine: (value) => const FlLine(
            color: AppTheme.border,
            strokeWidth: 1,
            dashArray: [4, 4],
          ),
        ),
        titlesData: const FlTitlesData(show: false),
        borderData: FlBorderData(show: false),
        lineTouchData: const LineTouchData(enabled: false),
        lineBarsData: [
          LineChartBarData(
            spots: spots,
            isCurved: true,
            color: AppTheme.ink,
            barWidth: 2,
            belowBarData: BarAreaData(show: true, color: AppTheme.fill),
            dotData: FlDotData(
              show: true,
              getDotPainter: (spot, percent, bar, index) => FlDotCirclePainter(
                radius: 4,
                color: index == spots.length - 1 ? AppTheme.ink : AppTheme.surface,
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
