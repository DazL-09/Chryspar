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
  int _amount = 0;
  bool _submitting = false;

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
      final current = ref.read(cashierProvider);
      if (!current.isAuthenticated || current.id == null || current.id!.isEmpty) {
        final verified = await showCashierPinSelection(context);
        if (verified == null || !mounted) return;
        cashier = ref.read(cashierProvider);
      }
    }

    if (!widget.isOpening && ref.read(terminalIdentityProvider).isTeam) {
      final current = ref.read(cashierProvider);
      final currentRole = (current.role ?? '').toUpperCase();
      final alreadyAuthorized = current.isAuthenticated &&
          (current.id == activeShift!.userId || currentRole == 'MANAGER' || currentRole == 'OWNER');
      if (!alreadyAuthorized) {
        final verified = await showCashierPinSelection(context);
        if (verified == null || !mounted) return;
        final role = (verified['role'] as String? ?? '').toUpperCase();
        final isShiftOwner = verified['id'] == activeShift!.userId;
        final isManagerOrOwner = role == 'MANAGER' || role == 'OWNER';
        if (!isShiftOwner && !isManagerOrOwner) {
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(
              backgroundColor: AppTheme.danger,
              content: Text(context.l10n.shiftCloseUnauthorized),
            ),
          );
          return;
        }
      }
    }

    if (widget.isOpening && _amount == 0) {
      final confirmed = await showDialog<bool>(
        context: context,
        builder: (dialogCtx) => AlertDialog(
          title: const Text('Buka Shift dengan Modal Rp 0?'),
          content: const Text(
            'Modal kas awal tercatat Rp 0. Lanjutkan buka shift?',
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
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(
              backgroundColor: AppTheme.primaryEmerald,
              content: Text(
                'Shift berhasil dibuka dengan modal ${CurrencyFormatter.format(_amount)}',
              ),
            ),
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
          actualCash: BigInt.from(_amount),
          status: 'CLOSED',
          openedAt: activeShift.openedAt,
          closedAt: now,
          enqueueSync: !isSolo,
        );

        await ref.read(activeShiftProvider.notifier).refreshActiveShift();
        if (!isSolo) {
          ref.read(syncWorkerProvider).flushOutbox();
        }

        if (mounted) {
          Navigator.of(context).pop();
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(
              backgroundColor: AppTheme.primaryEmerald,
              content: Text(
                isSolo
                    ? 'Shift berhasil ditutup dengan kas fisik ${CurrencyFormatter.format(_amount)}.'
                    : 'Shift berhasil ditutup dengan kas fisik ${CurrencyFormatter.format(_amount)}. Mengirim ke Web CMS...',
              ),
            ),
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

          Text(
            widget.isOpening
                ? 'Modal Kas Awal (Start Cash)'
                : 'Hitung Fisik Uang Laci (Actual Cash)',
            style: const TextStyle(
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
              prefixText: 'Rp ',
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
              ActionChip(
                label: const Text('Rp 50.000'),
                onPressed: () {
                  setState(() {
                    _amount = 50000;
                    _amountController.text = '50000';
                  });
                },
              ),
              ActionChip(
                label: const Text('Rp 100.000'),
                onPressed: () {
                  setState(() {
                    _amount = 100000;
                    _amountController.text = '100000';
                  });
                },
              ),
              ActionChip(
                label: const Text('Rp 200.000'),
                onPressed: () {
                  setState(() {
                    _amount = 200000;
                    _amountController.text = '200000';
                  });
                },
              ),
              ActionChip(
                label: const Text('Rp 500.000'),
                onPressed: () {
                  setState(() {
                    _amount = 500000;
                    _amountController.text = '500000';
                  });
                },
              ),
            ],
          ),

          const SizedBox(height: 24),
          SizedBox(
            width: double.infinity,
            child: ElevatedButton(
              style: ElevatedButton.styleFrom(
                backgroundColor: widget.isOpening
                    ? AppTheme.primaryEmerald
                    : AppTheme.accentAmber,
              ),
              onPressed: _submitting ? null : _handleShiftAction,
              child: Text(
                widget.isOpening
                    ? 'Buka Shift Sekarang'
                    : 'Tutup Shift Sekarang',
              ),
            ),
          ),
        ],
      ),
    );
  }
}
