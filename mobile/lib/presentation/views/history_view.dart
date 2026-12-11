import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';
import '../../core/l10n/l10n_ext.dart';
import '../../core/theme/app_theme.dart';
import '../../core/utils/currency_formatter.dart';
import '../../core/utils/responsive.dart';
import '../../data/local/database.dart';
import '../../services/receipt_service.dart';
import '../providers/app_providers.dart';
import '../viewmodels/history_viewmodel.dart';
import '../widgets/app_ui.dart';
import 'receipt_view.dart';

class HistoryView extends ConsumerWidget {
  const HistoryView({super.key});

  static const List<String> _filters = ['All', 'Synced', 'Queued'];

  Future<void> _openReceipt(BuildContext context, WidgetRef ref, LocalOrder order) async {
    final db = ref.read(databaseProvider);
    final items = await (db.select(db.localOrderItems)..where((tbl) => tbl.orderId.equals(order.id))).get();
    final shift = await (db.select(db.localShifts)..where((tbl) => tbl.id.equals(order.shiftId))).getSingleOrNull();
    if (!context.mounted) return;
    final receipt = ReceiptData(
      storeName: ref.read(terminalIdentityProvider).outletLabel,
      cashierName: shift?.cashierName ?? ref.read(cashierProvider).name ?? 'Kasir',
      customerName: order.customerName,
      invoiceNumber: order.invoiceNumber,
      createdAt: order.createdAt,
      paymentMethod: order.paymentMethod,
      totalAmount: order.totalAmount.toInt(),
      paymentAmount: order.paymentAmount.toInt(),
      changeAmount: order.changeAmount?.toInt() ?? 0,
      items: items
          .map((item) => ReceiptLineItem(
                name: item.productName,
                quantity: item.quantity,
                unitPrice: item.unitPrice.toInt(),
                subtotal: item.subtotal.toInt(),
              ))
          .toList(),
    );
    await Navigator.of(context).push(MaterialPageRoute(builder: (_) => ReceiptView(receipt: receipt)));
  }

  Future<void> _refreshData(BuildContext context, WidgetRef ref) async {
    try {
      final msg = await ref.read(historyViewModelProvider.notifier).refresh();
      if (!context.mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(msg)));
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
    final ordersAsync = ref.watch(allOrdersProvider);
    final historyState = ref.watch(historyViewModelProvider);
    final vm = ref.read(historyViewModelProvider.notifier);
    final identity = ref.watch(terminalIdentityProvider);
    final outletLabel = identity.outletLabel;
    final isSolo = identity.isSolo;
    final today = DateTime.now();

    final all = ordersAsync.value ?? [];
    final todayOrders = all.where((o) => _isSameDay(o.createdAt, today)).toList();
    final todaySales = todayOrders.fold<BigInt>(BigInt.zero, (sum, o) => sum + o.totalAmount);
    final orders = vm.filterOrders(all);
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
            onChanged: vm.setQuery,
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
          selectedIndex: historyState.filterIndex,
          onSelected: vm.setFilterIndex,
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
                          return GestureDetector(
                            onTap: () => _openReceipt(context, ref, order),
                            child: Container(
                              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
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
                                      const SizedBox(height: 6),
                                      SyncStatusDot(
                                        isSynced: order.isSynced,
                                        tooltip: order.isSynced ? l10n.historySynced : l10n.historyQueued,
                                      ),
                                    ],
                                  ),
                                ],
                              ),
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
                onRefresh: () => _refreshData(context, ref),
                child: listContent,
              );
            },
          ),
        ),
      ],
    );
  }

  static bool _isSameDay(DateTime a, DateTime b) =>
      a.year == b.year && a.month == b.month && a.day == b.day;
}
