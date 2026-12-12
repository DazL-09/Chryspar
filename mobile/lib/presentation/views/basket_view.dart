import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/l10n/l10n_ext.dart';
import '../../core/theme/app_theme.dart';
import '../../core/utils/currency_formatter.dart';
import '../providers/app_providers.dart';
import '../widgets/app_ui.dart';
import 'checkout_dialog.dart';
import 'shift_modal.dart';

class BasketView extends ConsumerStatefulWidget {
  const BasketView({super.key, this.embedded = false});

  final bool embedded;

  @override
  ConsumerState<BasketView> createState() => _BasketViewState();
}

class _BasketViewState extends ConsumerState<BasketView> {
  String _paymentMethod = 'CASH';
  String? _customerName;
  bool _clearing = false;

  Future<void> _clearAll() async {
    if (_clearing) return;
    final snapshot = {
      for (final entry in ref.read(cartProvider).entries)
        entry.key: entry.value.quantity,
    };
    if (snapshot.isEmpty) return;
    setState(() => _clearing = true);
    await Future.delayed(const Duration(milliseconds: 400));
    if (!mounted) return;
    final notifier = ref.read(cartProvider.notifier);
    final current = ref.read(cartProvider);
    for (final entry in snapshot.entries) {
      if (current[entry.key]?.quantity == entry.value) {
        notifier.updateQuantity(entry.key, 0);
      }
    }
    setState(() => _clearing = false);
  }

  Widget _animatedAmount(BigInt value, TextStyle style) {
    return AnimatedSwitcher(
      duration: const Duration(milliseconds: 200),
      transitionBuilder: (child, animation) => FadeTransition(
        opacity: animation,
        child: ScaleTransition(scale: animation, child: child),
      ),
      child: Text(
        CurrencyFormatter.formatBigInt(value),
        key: ValueKey(value),
        style: style,
      ),
    );
  }

  Future<void> _checkout() async {
    final activeShift = ref.read(activeShiftProvider);
    if (activeShift == null) {
      showAdaptiveSheet(
        context: context,
        builder: (_) => const ShiftModal(isOpening: true),
      );
      return;
    }
    await showAdaptiveSheet<void>(
      context: context,
      builder: (_) => CheckoutDialog(
        paymentMethod: _paymentMethod,
        customerName: _customerName,
      ),
    );
  }

  Future<void> _editCustomerName() async {
    final result = await showAdaptiveSheet<String>(
      context: context,
      builder: (_) => _CustomerNameSheet(initialName: _customerName ?? ''),
    );
    if (result != null && mounted) {
      setState(() => _customerName = result.isEmpty ? null : result);
    }
  }

  Future<void> _pickPaymentMethod() async {
    final picked = await showAdaptiveSheet<String>(
      context: context,
      builder: (sheetContext) => Padding(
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
    );
    if (picked != null && mounted) {
      setState(() => _paymentMethod = picked);
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final cart = ref.watch(cartProvider);
    final total = ref.watch(cartProvider.notifier).totalAmount;

    final body = Column(
      children: [
        ScreenHeader(
          title: l10n.basketTitle,
          actionIcon: cart.isEmpty ? null : Icons.delete_sweep_outlined,
          actionTooltip: cart.isEmpty ? null : l10n.basketClear,
          onAction: () => _clearAll(),
          onBack: widget.embedded ? null : () => Navigator.of(context).pop(),
        ),
        Expanded(
          child: cart.isEmpty
              ? EmptyState(
                  message: l10n.basketEmpty,
                  icon: Icons.shopping_cart_outlined,
                )
              : ListView(
                  padding: const EdgeInsets.all(16),
                  children: [
                    Text(
                      l10n.basketTotalProduct(cart.length),
                      style: AppTheme.sectionTitle,
                    ),
                    const SizedBox(height: 12),
                    for (final (index, item) in cart.values.indexed) ...[
                      TweenAnimationBuilder<double>(
                        key: ValueKey(item.product.id),
                        tween: Tween(begin: 1, end: _clearing ? 0 : 1),
                        duration: Duration(
                          milliseconds: 220 + index.clamp(0, 4) * 40,
                        ),
                        curve: Curves.easeInCubic,
                        builder: (context, value, child) => Opacity(
                          opacity: value,
                          child: FractionalTranslation(
                            translation: Offset(1 - value, 0),
                            child: child,
                          ),
                        ),
                        child: _BasketRow(item: item),
                      ),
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
                label: _customerName ?? l10n.basketSelectCustomer,
                trailing: _customerName != null
                    ? StatusPill(label: _customerName!, tone: PillTone.success)
                    : null,
                onTap: _editCustomerName,
              ),
              const SizedBox(height: 8),
              _SheetRow(
                icon: Icons.payments_outlined,
                label: l10n.basketSelectPayment,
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
                            l10n.basketSubtotal,
                            style: AppTheme.body.copyWith(color: AppTheme.inkMuted),
                          ),
                        ),
                        _animatedAmount(total, AppTheme.row),
                      ],
                    ),
                    const SizedBox(height: 10),
                    const Divider(),
                    const SizedBox(height: 10),
                    Row(
                      children: [
                        Expanded(child: Text(l10n.basketTotal, style: AppTheme.sectionTitle)),
                        _animatedAmount(total, AppTheme.stat),
                      ],
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 12),
              PressableScale(
                enabled: cart.isNotEmpty && !_clearing,
                child: ElevatedButton(
                  onPressed: cart.isEmpty || _clearing ? null : _checkout,
                  child: Row(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      Text(l10n.basketCheckout),
                      SizedBox(width: 8),
                      Icon(Icons.arrow_forward, size: 18),
                    ],
                  ),
                ),
              ),
            ],
          ),
        ),
      ],
    );

    if (widget.embedded) {
      return Container(
        color: AppTheme.canvas,
        child: body,
      );
    }

    return Scaffold(
      backgroundColor: AppTheme.canvas,
      body: SafeArea(
        bottom: false,
        child: body,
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
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
      decoration: AppTheme.card(),
      child: Row(
        children: [
          ProductVisual(name: item.product.name, size: 64, imageUrl: item.product.imageUrl),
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
          QtyStepperControl(
            qty: item.quantity,
            onAdd: () => ref.read(cartProvider.notifier).updateQuantity(item.product.id, item.quantity + 1),
            onDecrement: () => ref.read(cartProvider.notifier).updateQuantity(item.product.id, item.quantity - 1),
            onIncrement: () => ref.read(cartProvider.notifier).updateQuantity(item.product.id, item.quantity + 1),
          ),
        ],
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

class _CustomerNameSheet extends StatefulWidget {
  const _CustomerNameSheet({required this.initialName});

  final String initialName;

  @override
  State<_CustomerNameSheet> createState() => _CustomerNameSheetState();
}

class _CustomerNameSheetState extends State<_CustomerNameSheet> {
  late final TextEditingController _ctrl = TextEditingController(text: widget.initialName);

  @override
  void dispose() {
    _ctrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: EdgeInsets.fromLTRB(
        16,
        16,
        16,
        16 + MediaQuery.of(context).viewInsets.bottom,
      ),
      child: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text('Nama Pelanggan', style: AppTheme.sectionTitle),
            const SizedBox(height: 12),
            TextField(
              controller: _ctrl,
              autofocus: true,
              decoration: const InputDecoration(
                labelText: 'Nama Pelanggan (Opsional)',
                hintText: 'Contoh: Budi / Meja 4',
              ),
            ),
            const SizedBox(height: 12),
            Row(
              children: [
                Expanded(
                  child: TextButton(
                    onPressed: () => Navigator.of(context).pop(),
                    child: const Text('Batal'),
                  ),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: ElevatedButton(
                    onPressed: () => Navigator.of(context).pop(_ctrl.text.trim()),
                    child: const Text('Simpan'),
                  ),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}
