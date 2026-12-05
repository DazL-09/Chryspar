import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/theme/app_theme.dart';
import '../../core/utils/currency_formatter.dart';
import '../../services/receipt_service.dart';
import '../providers/app_providers.dart';

class CheckoutDialog extends ConsumerStatefulWidget {
  const CheckoutDialog({super.key});

  @override
  ConsumerState<CheckoutDialog> createState() => _CheckoutDialogState();
}

class _CheckoutDialogState extends ConsumerState<CheckoutDialog> {
  String _paymentMethod = 'CASH'; // 'CASH' or 'QRIS'
  int _receivedAmount = 0;
  final TextEditingController _cashController = TextEditingController();

  @override
  void initState() {
    super.initState();
    final total = ref.read(cartProvider.notifier).totalAmount.toInt();
    _receivedAmount = total;
    _cashController.text = _receivedAmount.toString();
  }

  @override
  void dispose() {
    _cashController.dispose();
    super.dispose();
  }

  void _setCashAmount(int amount) {
    setState(() {
      _receivedAmount = amount;
      _cashController.text = amount.toString();
    });
  }

  Future<void> _completeCheckout() async {
    final cart = ref.read(cartProvider);
    final totalBigInt = ref.read(cartProvider.notifier).totalAmount;
    final total = totalBigInt.toInt();
    final activeShift = ref.read(activeShiftProvider);
    final syncRepo = ref.read(syncRepositoryProvider);

    if (activeShift == null) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Shift kasir belum dibuka! Silakan buka shift terlebih dahulu.')),
      );
      return;
    }

    if (_paymentMethod == 'CASH' && _receivedAmount < total) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Uang tunai yang diterima kurang dari total belanja!')),
      );
      return;
    }

    final change = _paymentMethod == 'CASH' ? (_receivedAmount - total) : 0;
    final orderId = syncRepo.generateUUID();
    final now = DateTime.now();
    final invoiceNumber = 'INV/${now.year}${now.month.toString().padLeft(2, '0')}${now.day.toString().padLeft(2, '0')}/${orderId.substring(0, 8).toUpperCase()}';

    final itemsPayload = cart.values.map((c) {
      return {
        'id': syncRepo.generateUUID(),
        'product_id': c.product.id,
        'product_name': c.product.name,
        'quantity': c.quantity,
        'unit_price': c.product.sellingPrice.toInt(),
        'subtotal': c.subtotal.toInt(),
      };
    }).toList();

    final cashier = ref.read(cashierProvider);
    final receiptService = ref.read(receiptServiceProvider);
    final paymentAmount = _paymentMethod == 'CASH' ? _receivedAmount : total;
    final receiptData = ReceiptData(
      storeName: cashier.storeName ?? 'Chryspar POS',
      cashierName: cashier.name ?? 'Kasir',
      invoiceNumber: invoiceNumber,
      createdAt: now,
      paymentMethod: _paymentMethod,
      totalAmount: total,
      paymentAmount: paymentAmount,
      changeAmount: change,
      items: cart.values
          .map(
            (c) => ReceiptLineItem(
              name: c.product.name,
              quantity: c.quantity,
              unitPrice: c.product.sellingPrice.toInt(),
              subtotal: c.subtotal.toInt(),
            ),
          )
          .toList(),
    );

    // Enqueue order to local SQLite and sync_outbox (ADR-004, ADR-005, ADR-006)
    await syncRepo.saveAndEnqueueOrder(
      orderId: orderId,
      shiftId: activeShift.id,
      invoiceNumber: invoiceNumber,
      totalAmount: totalBigInt,
      paymentMethod: _paymentMethod,
      paymentAmount: BigInt.from(paymentAmount),
      changeAmount: BigInt.from(change),
      createdAt: now,
      items: itemsPayload,
    );

    // Clear cart
    ref.read(cartProvider.notifier).clear();

    if (mounted) {
      Navigator.of(context).pop();
      showDialog(
        context: context,
        builder: (dialogContext) => AlertDialog(
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
          title: Row(
            children: const [
              Icon(Icons.check_circle, color: AppTheme.primaryEmerald, size: 28),
              SizedBox(width: 8),
              Text('Transaksi Berhasil!'),
            ],
          ),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text('No. Invoice: $invoiceNumber', style: const TextStyle(fontWeight: FontWeight.bold)),
              const SizedBox(height: 8),
              Text('Total: ${CurrencyFormatter.format(total)}'),
              Text('Metode: $_paymentMethod'),
              if (_paymentMethod == 'CASH') ...[
                Text('Uang Diterima: ${CurrencyFormatter.format(_receivedAmount)}'),
                Text('Kembalian: ${CurrencyFormatter.format(change)}',
                    style: const TextStyle(fontWeight: FontWeight.bold, color: AppTheme.primaryEmerald)),
              ],
            ],
          ),
          actions: [
            TextButton.icon(
              onPressed: () => receiptService.printReceipt(receiptData),
              icon: const Icon(Icons.print_outlined, size: 18),
              label: const Text('Cetak Struk'),
            ),
            TextButton.icon(
              onPressed: () => receiptService.shareReceiptPdf(receiptData),
              icon: const Icon(Icons.share_outlined, size: 18),
              label: const Text('Bagikan PDF'),
            ),
            ElevatedButton(
              onPressed: () => Navigator.of(dialogContext).pop(),
              child: const Text('Selesai'),
            ),
          ],
        ),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final total = ref.watch(cartProvider.notifier).totalAmount.toInt();
    final change = _receivedAmount >= total ? (_receivedAmount - total) : 0;

    return Dialog(
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
      child: Container(
        padding: const EdgeInsets.all(24),
        constraints: const BoxConstraints(maxWidth: 480),
        child: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  const Text(
                    'Pembayaran',
                    style: TextStyle(fontSize: 20, fontWeight: FontWeight.bold, color: AppTheme.slateDark),
                  ),
                  IconButton(
                    icon: const Icon(Icons.close),
                    onPressed: () => Navigator.of(context).pop(),
                  ),
                ],
              ),
              const Divider(),
              const SizedBox(height: 12),

              // Total to pay
              Container(
                padding: const EdgeInsets.all(16),
                decoration: BoxDecoration(
                  color: AppTheme.emeraldSurface,
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(color: AppTheme.emeraldLight.withValues(alpha: 0.3)),
                ),
                child: Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    const Text('Total Tagihan', style: TextStyle(fontSize: 16, color: AppTheme.slateDark)),
                    Text(
                      CurrencyFormatter.format(total),
                      style: const TextStyle(fontSize: 22, fontWeight: FontWeight.bold, color: AppTheme.primaryEmerald),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 20),

              // Payment method selector
              const Text('Metode Pembayaran', style: TextStyle(fontWeight: FontWeight.bold, color: AppTheme.slateDark)),
              const SizedBox(height: 8),
              Row(
                children: [
                  Expanded(
                    child: OutlinedButton.icon(
                      style: OutlinedButton.styleFrom(
                        backgroundColor: _paymentMethod == 'CASH' ? AppTheme.emeraldSurface : Colors.white,
                        side: BorderSide(
                          color: _paymentMethod == 'CASH' ? AppTheme.primaryEmerald : AppTheme.slateBorder,
                          width: 2,
                        ),
                        padding: const EdgeInsets.symmetric(vertical: 12),
                      ),
                      onPressed: () => setState(() => _paymentMethod = 'CASH'),
                      icon: Icon(Icons.money, color: _paymentMethod == 'CASH' ? AppTheme.primaryEmerald : AppTheme.slateMuted),
                      label: Text('Tunai (CASH)',
                          style: TextStyle(
                            color: _paymentMethod == 'CASH' ? AppTheme.primaryEmerald : AppTheme.slateDark,
                            fontWeight: FontWeight.bold,
                          )),
                    ),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: OutlinedButton.icon(
                      style: OutlinedButton.styleFrom(
                        backgroundColor: _paymentMethod == 'QRIS' ? AppTheme.emeraldSurface : Colors.white,
                        side: BorderSide(
                          color: _paymentMethod == 'QRIS' ? AppTheme.primaryEmerald : AppTheme.slateBorder,
                          width: 2,
                        ),
                        padding: const EdgeInsets.symmetric(vertical: 12),
                      ),
                      onPressed: () => setState(() => _paymentMethod = 'QRIS'),
                      icon: Icon(Icons.qr_code, color: _paymentMethod == 'QRIS' ? AppTheme.primaryEmerald : AppTheme.slateMuted),
                      label: Text('QRIS Statis',
                          style: TextStyle(
                            color: _paymentMethod == 'QRIS' ? AppTheme.primaryEmerald : AppTheme.slateDark,
                            fontWeight: FontWeight.bold,
                          )),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 20),

              // Cash payment inputs
              if (_paymentMethod == 'CASH') ...[
                const Text('Uang Diterima', style: TextStyle(fontWeight: FontWeight.bold, color: AppTheme.slateDark)),
                const SizedBox(height: 8),
                TextField(
                  controller: _cashController,
                  keyboardType: TextInputType.number,
                  decoration: InputDecoration(
                    prefixText: 'Rp ',
                    border: OutlineInputBorder(borderRadius: BorderRadius.circular(10)),
                  ),
                  onChanged: (val) {
                    setState(() {
                      _receivedAmount = int.tryParse(val) ?? 0;
                    });
                  },
                ),
                const SizedBox(height: 10),

                // Quick money buttons
                Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  children: [
                    ActionChip(
                      label: const Text('Uang Pas'),
                      onPressed: () => _setCashAmount(total),
                    ),
                    ActionChip(
                      label: const Text('Rp 50.000'),
                      onPressed: () => _setCashAmount(50000),
                    ),
                    ActionChip(
                      label: const Text('Rp 100.000'),
                      onPressed: () => _setCashAmount(100000),
                    ),
                  ],
                ),
                const SizedBox(height: 16),

                // Change display
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    const Text('Kembalian:', style: TextStyle(fontSize: 16, color: AppTheme.slateDark)),
                    Text(
                      CurrencyFormatter.format(change),
                      style: const TextStyle(fontSize: 18, fontWeight: FontWeight.bold, color: AppTheme.primaryEmerald),
                    ),
                  ],
                ),
              ] else ...[
                // QRIS static instruction
                Container(
                  padding: const EdgeInsets.all(16),
                  decoration: BoxDecoration(
                    color: Colors.blue.shade50,
                    borderRadius: BorderRadius.circular(10),
                    border: Border.all(color: Colors.blue.shade200),
                  ),
                  child: Row(
                    children: const [
                      Icon(Icons.info_outline, color: Colors.blue),
                      SizedBox(width: 8),
                      Expanded(
                        child: Text(
                          'Tunjukkan QRIS toko kepada pelanggan. Pastikan dana masuk sebelum menyelesaikan transaksi.',
                          style: TextStyle(fontSize: 12, color: Colors.blue),
                        ),
                      ),
                    ],
                  ),
                ),
              ],

              const SizedBox(height: 24),
              SizedBox(
                width: double.infinity,
                child: ElevatedButton(
                  onPressed: _completeCheckout,
                  child: const Text('Selesaikan Transaksi'),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
