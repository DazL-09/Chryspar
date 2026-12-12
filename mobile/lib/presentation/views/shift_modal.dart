import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/l10n/l10n_ext.dart';
import '../../core/theme/app_theme.dart';
import '../../core/utils/currency_formatter.dart';
import '../providers/app_providers.dart';
import '../widgets/app_ui.dart';
import '../widgets/cashier_pin_dialog.dart';

class ShiftModal extends ConsumerStatefulWidget {
  final bool isOpening;

  const ShiftModal({super.key, required this.isOpening});

  @override
  ConsumerState<ShiftModal> createState() => _ShiftModalState();
}

class _ShiftModalState extends ConsumerState<ShiftModal> {
  final TextEditingController _amountController = TextEditingController();
  final GlobalKey<CashierPinFormState> _pinFormKey =
      GlobalKey<CashierPinFormState>();
  int _amount = 0;
  bool _submitting = false;
  String? _closeError;

  void _onPinFormChanged() {
    if (!mounted) return;
    setState(() => _closeError = null);
  }

  @override
  void dispose() {
    _amountController.dispose();
    super.dispose();
  }

  Future<void> _handleShiftAction() async {
    if (_submitting) return;
    var cashier = ref.read(cashierProvider);
    final activeShift = ref.read(activeShiftProvider);
    final shiftRepo = ref.read(shiftRepositoryProvider);

    if (!widget.isOpening && activeShift == null) return;

    if (widget.isOpening && ref.read(terminalIdentityProvider).isTeam) {
      final verified = await showCashierPinSelection(context);
      if (verified == null || !mounted) return;
      cashier = ref.read(cashierProvider);
    }

    if (!widget.isOpening && ref.read(terminalIdentityProvider).isTeam) {
      final verified = await _pinFormKey.currentState?.verify();
      if (verified == null || !mounted) return;
      if (verified['id'] != activeShift!.userId) {
        setState(() => _closeError = context.l10n.shiftCloseUnauthorized);
        return;
      }
    }

    if (widget.isOpening && _amount == 0) {
      final confirmed = await showDialog<bool>(
        context: context,
        builder: (dialogCtx) => AlertDialog(
          title: Text('Buka Shift dengan Modal ${CurrencyFormatter.symbolLabel} 0?'),
          content: Text(
            'Modal kas awal tercatat ${CurrencyFormatter.symbolLabel} 0. Lanjutkan buka shift?',
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.of(dialogCtx).pop(false),
              child: const Text('Batal'),
            ),
            ElevatedButton(
              onPressed: () => Navigator.of(dialogCtx).pop(true),
              child: const Text('Ya, Buka Shift'),
            ),
          ],
        ),
      );
      if (confirmed != true || !mounted) return;
    }

    setState(() => _submitting = true);
    try {
      final isSolo = ref.read(terminalIdentityProvider).isSolo;
      if (widget.isOpening) {
        final shiftId = shiftRepo.generateUUID();
        final now = DateTime.now();

        await shiftRepo.saveAndEnqueueShift(
          shiftId: shiftId,
          storeId: cashier.storeId ?? 'default-store',
          userId: cashier.id ?? 'unknown-cashier',
          cashierName: cashier.name ?? 'Kasir',
          startCash: BigInt.from(_amount),
          status: 'OPEN',
          openedAt: now,
          enqueueSync: !isSolo,
        );

        await ref.read(activeShiftProvider.notifier).refreshActiveShift();
        if (!isSolo) {
          ref.read(syncWorkerProvider).flushOutbox();
        }

        if (mounted) {
          Navigator.of(context).pop();
          showAppSnackBar(
            context,
            'Shift berhasil dibuka dengan modal ${CurrencyFormatter.format(_amount)}',
            backgroundColor: AppTheme.primaryEmerald,
          );
        }
      } else {
        final now = DateTime.now();
        await shiftRepo.saveAndEnqueueShift(
          shiftId: activeShift!.id,
          storeId: activeShift.storeId,
          userId: activeShift.userId,
          cashierName: activeShift.cashierName,
          startCash: activeShift.startCash,
          status: 'CLOSED',
          openedAt: activeShift.openedAt,
          closedAt: now,
          enqueueSync: !isSolo,
        );

        await ref.read(activeShiftProvider.notifier).refreshActiveShift();
        if (!isSolo) {
          ref.read(cashierProvider.notifier).logout();
          ref.read(syncWorkerProvider).flushOutbox();
        }

        if (mounted) {
          Navigator.of(context).pop();
          showAppSnackBar(
            context,
            isSolo ? 'Shift berhasil ditutup.' : 'Shift berhasil ditutup. Mengirim ke Web CMS...',
            backgroundColor: AppTheme.primaryEmerald,
          );
        }
      }
    } finally {
      if (mounted) {
        setState(() => _submitting = false);
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final isTeam = ref.watch(terminalIdentityProvider).isTeam;
    final activeShift = ref.watch(activeShiftProvider);
    final pinState = _pinFormKey.currentState;
    final closePinBlocked =
        !widget.isOpening && isTeam && !(pinState?.canVerify ?? false);
    return SingleChildScrollView(
      padding: EdgeInsets.fromLTRB(
        24,
        16,
        24,
        24 + MediaQuery.of(context).viewInsets.bottom,
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          AdaptiveSheetHeader(
            icon: widget.isOpening
                ? Icons.lock_open_rounded
                : Icons.lock_outline_rounded,
            title: widget.isOpening
                ? l10n.shiftOpenTitle
                : l10n.shiftCloseTitle,
            iconColor: widget.isOpening ? AppTheme.success : AppTheme.warn,
            iconBgColor: widget.isOpening
                ? AppTheme.successSoft
                : AppTheme.warnSoft,
          ),
          const SizedBox(height: 16),

          if (!widget.isOpening) ...[
            Text(
              'Dibuka oleh ${activeShift?.cashierName ?? '-'}',
              style: const TextStyle(color: AppTheme.inkMuted),
            ),
            const SizedBox(height: 12),
            if (isTeam) ...[
              CashierPinForm(
                key: _pinFormKey,
                onlyCashierId: activeShift?.userId,
                onChanged: _onPinFormChanged,
              ),
              if (_closeError != null) ...[
                const SizedBox(height: 8),
                Text(
                  _closeError!,
                  style: const TextStyle(color: AppTheme.danger),
                ),
              ],
              const SizedBox(height: 12),
            ],
          ],

          if (widget.isOpening) ...[
            const Text(
              'Modal Kas Awal (Start Cash)',
              style: TextStyle(
                fontWeight: FontWeight.bold,
                color: AppTheme.slateDark,
              ),
            ),
            const SizedBox(height: 8),

            TextField(
              controller: _amountController,
              keyboardType: TextInputType.number,
              autofocus: true,
              decoration: InputDecoration(
                prefixText: '${CurrencyFormatter.symbolLabel} ',
                hintText: '0',
                border: OutlineInputBorder(
                  borderRadius: BorderRadius.circular(10),
                ),
              ),
              onChanged: (val) {
                setState(() {
                  _amount = CurrencyFormatter.parse(val);
                });
              },
            ),
            const SizedBox(height: 12),

            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: [
                for (final minor in CurrencyFormatter.quickAmountMinors)
                  ActionChip(
                    label: Text(CurrencyFormatter.format(minor)),
                    onPressed: () {
                      setState(() {
                        _amount = minor;
                        _amountController.text = CurrencyFormatter.formatForInput(minor);
                      });
                    },
                  ),
              ],
            ),
          ],

          const SizedBox(height: 24),
          SizedBox(
            width: double.infinity,
            child: PressableScale(
              enabled: !(_submitting || closePinBlocked),
              child: ElevatedButton(
                style: ElevatedButton.styleFrom(
                  backgroundColor: widget.isOpening
                      ? AppTheme.primaryEmerald
                      : AppTheme.accentAmber,
                ),
                onPressed: (_submitting || closePinBlocked)
                    ? null
                    : _handleShiftAction,
                child: Text(
                  widget.isOpening
                      ? 'Buka Shift Sekarang'
                      : 'Tutup Shift Sekarang',
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}
