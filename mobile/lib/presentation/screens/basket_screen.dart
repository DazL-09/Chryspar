import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/theme/app_theme.dart';
import '../../core/utils/currency_formatter.dart';
import '../providers/app_providers.dart';
import '../widgets/app_ui.dart';
import 'checkout_dialog.dart';
import 'shift_modal.dart';

class BasketScreen extends ConsumerStatefulWidget {
  const BasketScreen({super.key});

  @override
  ConsumerState<BasketScreen> createState() => _BasketScreenState();
}

class _BasketScreenState extends ConsumerState<BasketScreen> {
  String _paymentMethod = 'CASH';
  String? _customerName;

  Future<void> _checkout() async {
    final activeShift = ref.read(activeShiftProvider);
    if (activeShift == null) {
      showDialog(
        context: context,
        builder: (_) => const ShiftModal(isOpening: true),
      );
      return;
    }
    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      builder: (_) => CheckoutDialog(
        paymentMethod: _paymentMethod,
        customerName: _customerName,
      ),
    );
  }

  Future<void> _editCustomerName() async {
    final result = await showDialog<String>(
      context: context,
      builder: (_) => _CustomerNameDialog(initialName: _customerName ?? ''),
    );
    if (result != null && mounted) {
      setState(() => _customerName = result.isEmpty ? null : result);
    }
  }

  Future<void> _pickPaymentMethod() async {
    final picked = await showModalBottomSheet<String>(
      context: context,
      builder: (sheetContext) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text('Select Payment Method', style: AppTheme.sectionTitle),
              const SizedBox(height: 12),
              for (final method in ['CASH', 'QRIS'])
                Padding(
                  padding: const EdgeInsets.only(bottom: 8),
                  child: OutlinedButton(
                    onPressed: () => Navigator.of(sheetContext).pop(method),
                    child: Text(method),
                  ),
                ),
            ],
          ),
        ),
      ),
    );
    if (picked != null && mounted) {
      setState(() => _paymentMethod = picked);
    }
  }

  @override
  Widget build(BuildContext context) {
    final cart = ref.watch(cartProvider);
    final total = ref.watch(cartProvider.notifier).totalAmount;

    return Scaffold(
      backgroundColor: AppTheme.canvas,
      body: SafeArea(
        bottom: false,
        child: Column(
          children: [
            ScreenHeader(
              title: 'Basket',
              actionLabel: cart.isEmpty ? null : 'Clear',
              onAction: () => ref.read(cartProvider.notifier).clear(),
              onBack: () => Navigator.of(context).pop(),
            ),
            Expanded(
              child: cart.isEmpty
                  ? const EmptyState(
                      message: 'Keranjang masih kosong',
                      icon: Icons.shopping_cart_outlined,
                    )
                  : ListView(
                      padding: const EdgeInsets.all(16),
                      children: [
                        Text(
                          'Total Product (${cart.length})',
                          style: AppTheme.sectionTitle,
                        ),
                        const SizedBox(height: 12),
                        for (final item in cart.values) ...[
                          _BasketRow(item: item),
                          const SizedBox(height: 10),
                        ],
                      ],
                    ),
            ),
            Container(
              width: double.infinity,
              padding: const EdgeInsets.fromLTRB(16, 20, 16, 16),
              decoration: const BoxDecoration(
                color: AppTheme.surface,
                borderRadius: BorderRadius.vertical(top: Radius.circular(AppTheme.radiusSheet)),
                border: Border(top: BorderSide(color: AppTheme.border)),
              ),
              child: Column(
                children: [
                  _SheetRow(
                    icon: Icons.person_outline,
                    label: _customerName ?? 'Select Customer Name',
                    trailing: _customerName != null
                        ? StatusPill(label: _customerName!, tone: PillTone.success)
                        : null,
                    onTap: _editCustomerName,
                  ),
                  const SizedBox(height: 8),
                  _SheetRow(
                    icon: Icons.payments_outlined,
                    label: 'Select Payment Method',
                    trailing: StatusPill(
                      label: _paymentMethod,
                      tone: _paymentMethod == 'CASH' ? PillTone.success : PillTone.neutral,
                    ),
                    onTap: _pickPaymentMethod,
                  ),
                  const SizedBox(height: 12),
                  Container(
                    padding: const EdgeInsets.all(16),
                    decoration: AppTheme.card(radius: AppTheme.radiusMd),
                    child: Column(
                      children: [
                        Row(
                          children: [
                            Expanded(
                              child: Text(
                                'Total',
                                style: AppTheme.body.copyWith(color: AppTheme.inkMuted),
                              ),
                            ),
                            Text(
                              CurrencyFormatter.formatBigInt(total),
                              style: AppTheme.row,
                            ),
                          ],
                        ),
                        const SizedBox(height: 10),
                        const Divider(),
                        const SizedBox(height: 10),
                        Row(
                          children: [
                            Expanded(child: Text('TOTAL', style: AppTheme.sectionTitle)),
                            Text(
                              CurrencyFormatter.formatBigInt(total),
                              style: AppTheme.stat,
                            ),
                          ],
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 12),
                  ElevatedButton(
                    onPressed: cart.isEmpty ? null : _checkout,
                    child: const Row(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        Text('CHECK OUT'),
                        SizedBox(width: 8),
                        Icon(Icons.arrow_forward, size: 18),
                      ],
                    ),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _BasketRow extends ConsumerWidget {
  const _BasketRow({required this.item});

  final CartItem item;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    return Container(
      padding: const EdgeInsets.all(12),
      decoration: AppTheme.card(),
      child: Row(
        children: [
          ProductThumb(size: 64, imageUrl: item.product.imageUrl),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(item.product.name, maxLines: 1, overflow: TextOverflow.ellipsis, style: AppTheme.row),
                const SizedBox(height: 2),
                Text(
                  CurrencyFormatter.formatBigInt(item.product.sellingPrice),
                  style: AppTheme.meta,
                ),
              ],
            ),
          ),
          _StepperButton(
            icon: Icons.remove,
            onTap: () => ref.read(cartProvider.notifier).updateQuantity(item.product.id, item.quantity - 1),
          ),
          SizedBox(
            width: 32,
            child: Center(child: Text('${item.quantity}', style: AppTheme.row)),
          ),
          _StepperButton(
            icon: Icons.add,
            onTap: () => ref.read(cartProvider.notifier).updateQuantity(item.product.id, item.quantity + 1),
          ),
        ],
      ),
    );
  }
}

class _StepperButton extends StatelessWidget {
  const _StepperButton({required this.icon, required this.onTap});

  final IconData icon;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: onTap,
      child: Container(
        width: 40,
        height: 40,
        decoration: BoxDecoration(
          color: AppTheme.fill,
          borderRadius: BorderRadius.circular(AppTheme.radiusMd),
        ),
        child: Icon(icon, size: 18, color: AppTheme.ink),
      ),
    );
  }
}

class _SheetRow extends StatelessWidget {
  const _SheetRow({required this.icon, required this.label, this.trailing, this.onTap});

  final IconData icon;
  final String label;
  final Widget? trailing;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: onTap,
      child: Container(
        height: 56,
        padding: const EdgeInsets.symmetric(horizontal: 16),
        decoration: BoxDecoration(
          color: AppTheme.fill,
          borderRadius: BorderRadius.circular(AppTheme.radiusMd),
        ),
        child: Row(
          children: [
            Icon(icon, size: 20, color: AppTheme.inkMuted),
            const SizedBox(width: 10),
            Expanded(child: Text(label, style: AppTheme.row)),
            ?trailing,
            if (trailing != null) const SizedBox(width: 8),
            const Icon(Icons.chevron_right, size: 20, color: AppTheme.inkMuted),
          ],
        ),
      ),
    );
  }
}

class _CustomerNameDialog extends StatefulWidget {
  const _CustomerNameDialog({required this.initialName});

  final String initialName;

  @override
  State<_CustomerNameDialog> createState() => _CustomerNameDialogState();
}

class _CustomerNameDialogState extends State<_CustomerNameDialog> {
  late final TextEditingController _ctrl = TextEditingController(text: widget.initialName);

  @override
  void dispose() {
    _ctrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      title: const Text('Nama Pelanggan'),
      content: TextField(
        controller: _ctrl,
        autofocus: true,
        decoration: const InputDecoration(
          labelText: 'Nama Pelanggan (Opsional)',
          hintText: 'Contoh: Budi / Meja 4',
        ),
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.of(context).pop(),
          child: const Text('Batal'),
        ),
        ElevatedButton(
          onPressed: () => Navigator.of(context).pop(_ctrl.text.trim()),
          child: const Text('Simpan'),
        ),
      ],
    );
  }
}
