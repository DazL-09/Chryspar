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

class HistoryScreen extends ConsumerStatefulWidget {
  const HistoryScreen({super.key});

  @override
  ConsumerState<HistoryScreen> createState() => _HistoryScreenState();
}

class _HistoryScreenState extends ConsumerState<HistoryScreen> {
  int _filterIndex = 0;
  String _query = '';

  static const List<String> _filters = ['All', 'Synced', 'Queued'];

  Future<void> _refreshData() async {
    try {
      final result = await ref.read(syncWorkerProvider).flushOutbox();
      await ref.read(activeShiftProvider.notifier).refreshActiveShift();
      if (!mounted) return;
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
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Gagal menyinkronkan data: $e')),
        );
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final db = ref.watch(databaseProvider);
    final identity = ref.watch(terminalIdentityProvider);
    final outletLabel = identity.outletLabel;
    final isSolo = identity.isSolo;
    final today = DateTime.now();

    return StreamBuilder<List<LocalOrder>>(
      stream: db.watchOrders(),
      builder: (context, snapshot) {
        final all = snapshot.data ?? [];
        final todayOrders = all.where((o) => _isSameDay(o.createdAt, today)).toList();
        final todaySales = todayOrders.fold<BigInt>(BigInt.zero, (sum, o) => sum + o.totalAmount);
        final orders = _applyFilter(all);

        final l10n = context.l10n;
        return Column(
          children: [
            DarkHeader(
              eyebrow: outletLabel.toUpperCase(),
              title: l10n.historyTitle,
              trailing: Container(
                padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                decoration: BoxDecoration(
                  color: AppTheme.inkBorder,
                  borderRadius: BorderRadius.circular(999),
                ),
                child: Row(
                  children: [
                    const Icon(Icons.calendar_today_outlined, size: 14, color: Colors.white),
                    const SizedBox(width: 6),
                    Text(
                      DateFormat('yyyy/MM/dd').format(today),
                      style: AppTheme.label.copyWith(color: Colors.white),
                    ),
                  ],
                ),
              ),
              stats: [
                DarkStat(label: l10n.historyOrdersToday, value: '${todayOrders.length}'),
                DarkStat(label: l10n.historyTotalSales, value: CurrencyFormatter.formatBigInt(todaySales)),
              ],
            ),
            Padding(
              padding: const EdgeInsets.all(16),
              child: TextField(
                onChanged: (val) => setState(() => _query = val.trim().toLowerCase()),
                decoration: InputDecoration(
                  hintText: l10n.historySearchHint,
                  prefixIcon: const Icon(Icons.search, size: 20, color: AppTheme.inkMuted),
                  border: OutlineInputBorder(
                    borderRadius: BorderRadius.circular(999),
                    borderSide: const BorderSide(color: AppTheme.border),
                  ),
                  enabledBorder: OutlineInputBorder(
                    borderRadius: BorderRadius.circular(999),
                    borderSide: const BorderSide(color: AppTheme.border),
                  ),
                  focusedBorder: OutlineInputBorder(
                    borderRadius: BorderRadius.circular(999),
                    borderSide: const BorderSide(color: AppTheme.ink),
                  ),
                ),
              ),
            ),
            PillTabs(
              labels: _filters,
              selectedIndex: _filterIndex,
              onSelected: (index) => setState(() => _filterIndex = index),
            ),
            const SizedBox(height: 12),
            Expanded(
              child: Builder(
                builder: (context) {
                  final listContent = orders.isEmpty
                      ? (isSolo
                          ? EmptyState(message: l10n.historyEmpty, icon: Icons.receipt_long_outlined)
                          : ListView(
                              physics: const AlwaysScrollableScrollPhysics(),
                              children: [
                                const SizedBox(height: 80),
                                EmptyState(message: l10n.historyEmpty, icon: Icons.receipt_long_outlined),
                              ],
                            ))
                      : LayoutBuilder(
                          builder: (context, constraints) {
                            final cols = Responsive.gridColumns(
                              constraints.maxWidth,
                              minColumnWidth: 320,
                              minCols: 1,
                              maxCols: 3,
                            );
                            Widget buildOrderCard(int index) {
                              final order = orders[index];
                              return Container(
                                padding: const EdgeInsets.all(14),
                                decoration: AppTheme.card(),
                                child: Row(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Expanded(
                                      child: Column(
                                        crossAxisAlignment: CrossAxisAlignment.start,
                                        children: [
                                          Text(order.invoiceNumber, style: AppTheme.row),
                                          const SizedBox(height: 2),
                                          Text(
                                            '${DateFormat('HH:mm').format(order.createdAt)} · ${order.paymentMethod}',
                                            style: AppTheme.meta,
                                          ),
                                        ],
                                      ),
                                    ),
                                    Column(
                                      crossAxisAlignment: CrossAxisAlignment.end,
                                      children: [
                                        Text(CurrencyFormatter.formatBigInt(order.totalAmount), style: AppTheme.row),
                                        const SizedBox(height: 4),
                                        StatusPill(
                                          label: order.isSynced ? l10n.historySynced : l10n.historyQueued,
                                          tone: order.isSynced ? PillTone.success : PillTone.warn,
                                        ),
                                      ],
                                    ),
                                  ],
                                ),
                              );
                            }

                            if (cols == 1) {
                              return ListView.separated(
                                physics: isSolo ? null : const AlwaysScrollableScrollPhysics(),
                                padding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
                                itemCount: orders.length,
                                separatorBuilder: (_, _) => const SizedBox(height: 10),
                                itemBuilder: (_, index) => buildOrderCard(index),
                              );
                            }

                            return GridView.builder(
                              physics: isSolo ? null : const AlwaysScrollableScrollPhysics(),
                              padding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
                              gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(
                                crossAxisCount: cols,
                                mainAxisExtent: 86,
                                crossAxisSpacing: 12,
                                mainAxisSpacing: 12,
                              ),
                              itemCount: orders.length,
                              itemBuilder: (_, index) => buildOrderCard(index),
                            );
                          },
                        );

                  if (isSolo) {
                    return listContent;
                  }
                  return RefreshIndicator(
                    onRefresh: _refreshData,
                    child: listContent,
                  );
                },
              ),
            ),
          ],
        );
      },
    );
  }

  List<LocalOrder> _applyFilter(List<LocalOrder> all) {
    var orders = all;
    if (_filterIndex == 1) orders = all.where((o) => o.isSynced).toList();
    if (_filterIndex == 2) orders = all.where((o) => !o.isSynced).toList();
    if (_query.isNotEmpty) {
      orders = orders
          .where((o) =>
              o.invoiceNumber.toLowerCase().contains(_query) ||
              o.paymentMethod.toLowerCase().contains(_query))
          .toList();
    }
    return orders;
  }

  static bool _isSameDay(DateTime a, DateTime b) =>
      a.year == b.year && a.month == b.month && a.day == b.day;
}
