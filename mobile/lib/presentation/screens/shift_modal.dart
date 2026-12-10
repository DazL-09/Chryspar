import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/l10n/l10n_ext.dart';
import '../../core/theme/app_theme.dart';
import '../../core/utils/currency_formatter.dart';
import '../providers/app_providers.dart';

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
    final cashier = ref.read(cashierProvider);
    final activeShift = ref.read(activeShiftProvider);
    final syncRepo = ref.read(syncRepositoryProvider);

    if (!widget.isOpening && activeShift == null) return;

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
        final shiftId = syncRepo.generateUUID();
        final now = DateTime.now();

        await syncRepo.saveAndEnqueueShift(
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
              content: Text('Shift berhasil dibuka dengan modal ${CurrencyFormatter.format(_amount)}'),
            ),
          );
        }
      } else {
        final now = DateTime.now();
        await syncRepo.saveAndEnqueueShift(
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
                    : 'Shift berhasil ditutup dengan kas fisik ${CurrencyFormatter.format(_amount)} (Blind Count). Mengirim ke Web CMS...',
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
    return Dialog(
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
      child: Container(
        padding: const EdgeInsets.all(24),
        constraints: const BoxConstraints(maxWidth: 420),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Row(
                  children: [
                    Icon(
                      widget.isOpening ? Icons.lock_open : Icons.lock_outline,
                      color: widget.isOpening ? AppTheme.primaryEmerald : AppTheme.accentAmber,
                    ),
                    const SizedBox(width: 8),
                    Text(
                      widget.isOpening ? l10n.shiftOpenTitle : l10n.shiftCloseTitle,
                      style: const TextStyle(fontSize: 18, fontWeight: FontWeight.bold, color: AppTheme.slateDark),
                    ),
                  ],
                ),
                IconButton(
                  icon: const Icon(Icons.close),
                  tooltip: l10n.commonClose,
                  onPressed: () => Navigator.of(context).pop(),
                ),
              ],
            ),
            const Divider(),
            const SizedBox(height: 12),

            if (!widget.isOpening) ...[
              Container(
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: Colors.amber.shade50,
                  borderRadius: BorderRadius.circular(8),
                  border: Border.all(color: Colors.amber.shade200),
                ),
                child: Row(
                  children: [
                    const Icon(Icons.visibility_off, color: AppTheme.accentAmber, size: 20),
                    const SizedBox(width: 8),
                    Expanded(
                      child: Text(
                        l10n.shiftBlindCountNotice,
                        style: TextStyle(fontSize: 12, color: AppTheme.slateDark),
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 16),
            ],

            Text(
              widget.isOpening ? 'Modal Kas Awal (Start Cash)' : 'Hitung Fisik Uang Laci (Actual Cash)',
              style: const TextStyle(fontWeight: FontWeight.bold, color: AppTheme.slateDark),
            ),
            const SizedBox(height: 8),

            TextField(
              controller: _amountController,
              keyboardType: TextInputType.number,
              autofocus: true,
              decoration: InputDecoration(
                prefixText: 'Rp ',
                hintText: '0',
                border: OutlineInputBorder(borderRadius: BorderRadius.circular(10)),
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
                  backgroundColor: widget.isOpening ? AppTheme.primaryEmerald : AppTheme.accentAmber,
                ),
                onPressed: _submitting ? null : _handleShiftAction,
                child: Text(widget.isOpening ? 'Buka Shift Sekarang' : 'Tutup Shift Sekarang'),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
