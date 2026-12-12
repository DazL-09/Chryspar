import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';
import '../../core/theme/app_theme.dart';
import '../../core/utils/currency_formatter.dart';
import '../../core/utils/responsive.dart';
import '../../services/receipt_service.dart';
import '../providers/app_providers.dart';
import '../widgets/app_ui.dart';

class ReceiptView extends ConsumerWidget {
  const ReceiptView({super.key, required this.receipt});

  final ReceiptData receipt;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final service = ref.read(receiptServiceProvider);
    final time = DateFormat('dd MMM yyyy · HH:mm').format(receipt.createdAt);

    return Scaffold(
      backgroundColor: AppTheme.canvas,
      body: SafeArea(
        bottom: false,
        child: Column(
          children: [
            ScreenHeader(
              title: 'Receipt',
              onBack: () => Navigator.of(context).pop(),
            ),
            Expanded(
              child: ResponsiveCenter(
                maxWidth: 540,
                child: ListView(
                  padding: const EdgeInsets.all(16),
                  children: [
                  Container(
                    padding: const EdgeInsets.all(16),
                    decoration: AppTheme.card(),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        const Center(
                          child: StatusPill(label: 'Payment Completed', tone: PillTone.success),
                        ),
                        const SizedBox(height: 12),
                        Text(
                          receipt.storeName,
                          textAlign: TextAlign.center,
                          style: AppTheme.sectionTitle,
                        ),
                        const SizedBox(height: 2),
                        Text(
                          '$time · ${receipt.paymentMethod}',
                          textAlign: TextAlign.center,
                          style: AppTheme.meta,
                        ),
                        const SizedBox(height: 14),
                        const Divider(),
                        const SizedBox(height: 10),
                        _kv('Cashier', receipt.cashierName),
                        if ((receipt.customerName ?? '').isNotEmpty) ...[
                          const SizedBox(height: 6),
                          _kv('Customer', receipt.customerName!),
                        ],
                        const SizedBox(height: 6),
                        _kv('Payment', receipt.paymentMethod),
                        const SizedBox(height: 10),
                        const Divider(),
                        const SizedBox(height: 10),
                        for (final item in receipt.items) ...[
                          Row(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Expanded(
                                child: Text(
                                  '${item.quantity}x ${item.name}',
                                  style: AppTheme.body,
                                ),
                              ),
                              Text(CurrencyFormatter.format(item.subtotal), style: AppTheme.row),
                            ],
                          ),
                          const SizedBox(height: 6),
                        ],
                        const SizedBox(height: 6),
                        const Divider(),
                        const SizedBox(height: 10),
                        Row(
                          children: [
                            Expanded(child: Text('Subtotal', style: AppTheme.body.copyWith(color: AppTheme.inkMuted))),
                            Text(CurrencyFormatter.format(receipt.subtotal ?? receipt.totalAmount), style: AppTheme.row),
                          ],
                        ),
                        if (receipt.taxAmount > 0)
                          for (final t in receipt.taxLines) ...[
                            const SizedBox(height: 6),
                            Row(
                              children: [
                                Expanded(
                                  child: Text(
                                    '${t.name} (${(t.rateBps / 100).toStringAsFixed(2).replaceAll(RegExp(r'\.?0+$'), '')}%)',
                                    style: AppTheme.body.copyWith(color: AppTheme.inkMuted),
                                  ),
                                ),
                                Text(CurrencyFormatter.format(t.amount), style: AppTheme.row),
                              ],
                            ),
                          ],
                        const SizedBox(height: 10),
                        Row(
                          children: [
                            Expanded(child: Text('TOTAL', style: AppTheme.sectionTitle)),
                            Text(CurrencyFormatter.format(receipt.totalAmount), style: AppTheme.stat),
                          ],
                        ),
                        if (receipt.paymentMethod == 'CASH' && receipt.changeAmount > 0) ...[
                          const SizedBox(height: 6),
                          Row(
                            children: [
                              Expanded(child: Text('Kembalian', style: AppTheme.meta)),
                              Text(CurrencyFormatter.format(receipt.changeAmount), style: AppTheme.meta),
                            ],
                          ),
                        ],
                        const SizedBox(height: 14),
                        const Divider(),
                        const SizedBox(height: 12),
                        Center(child: Text('Thank You', style: AppTheme.row)),
                        const SizedBox(height: 10),
                        _Barcode(value: receipt.invoiceNumber),
                        const SizedBox(height: 6),
                        Center(
                          child: Text(
                            receipt.invoiceNumber,
                            style: AppTheme.meta.copyWith(color: AppTheme.inkSubtle),
                          ),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 16),
                  Row(
                    children: [
                      Expanded(
                        child: PressableScale(
                          child: ElevatedButton.icon(
                            onPressed: () => service.printReceipt(receipt),
                            icon: const Icon(Icons.print_outlined, size: 18),
                            label: const Text('PRINT'),
                          ),
                        ),
                      ),
                      const SizedBox(width: 12),
                      Expanded(
                        child: PressableScale(
                          child: OutlinedButton.icon(
                            onPressed: () => service.shareReceiptPdf(receipt),
                            icon: const Icon(Icons.share_outlined, size: 18),
                            label: const Text('Share'),
                          ),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 12),
                  TextButton(
                    onPressed: () => Navigator.of(context).pop(),
                    child: Text('Selesai', style: AppTheme.label.copyWith(color: AppTheme.inkMuted)),
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    ),
  );
  }

  Widget _kv(String label, String value) {
    return Row(
      children: [
        Expanded(child: Text(label, style: AppTheme.body.copyWith(color: AppTheme.inkMuted))),
        Text(value, style: AppTheme.row),
      ],
    );
  }
}

class _Barcode extends StatelessWidget {
  const _Barcode({required this.value});

  final String value;

  @override
  Widget build(BuildContext context) {
    final code = value.codeUnits;
    return SizedBox(
      height: 46,
      child: Row(
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          for (var i = 0; i < 60; i++)
            Container(
              width: (code[i % code.length] % 3) + 1,
              margin: const EdgeInsets.symmetric(horizontal: 1),
              color: AppTheme.ink,
            ),
        ],
      ),
    );
  }
}
