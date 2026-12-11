import 'dart:io';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:image_picker/image_picker.dart';
import 'package:path_provider/path_provider.dart';
import '../../core/l10n/l10n_ext.dart';
import '../../core/theme/app_theme.dart';
import '../../core/utils/currency_formatter.dart';
import '../../core/utils/responsive.dart';
import '../providers/app_providers.dart';
import '../viewmodels/checkout_viewmodel.dart';
import '../widgets/cashier_pin_dialog.dart';
import 'receipt_view.dart';

class CheckoutDialog extends ConsumerStatefulWidget {
  const CheckoutDialog({
    super.key,
    this.paymentMethod = 'CASH',
    this.customerName,
  });

  final String paymentMethod;
  final String? customerName;

  @override
  ConsumerState<CheckoutDialog> createState() => _CheckoutDialogState();
}

class _CheckoutDialogState extends ConsumerState<CheckoutDialog> {
  late String _paymentMethod = widget.paymentMethod;
  int _receivedAmount = 0;
  final TextEditingController _cashController = TextEditingController();
  String? _localQrisPhotoPath;

  Future<String> _copyProofToPermanentStorage(String sourcePath) async {
    final docs = await getApplicationDocumentsDirectory();
    final dir = Directory('${docs.path}/qris-proofs');
    if (!await dir.exists()) {
      await dir.create(recursive: true);
    }
    final ext = sourcePath.split('.').last.toLowerCase();
    final safeExt = (ext == 'jpg' || ext == 'jpeg' || ext == 'webp' || ext == 'png') ? ext : 'jpg';
    final dest = File('${dir.path}/${DateTime.now().millisecondsSinceEpoch}.$safeExt');
    await File(sourcePath).copy(dest.path);
    return dest.path;
  }

  Future<void> _captureQrisPhoto() async {
    try {
      final picked = await ImagePicker().pickImage(
        source: ImageSource.camera,
        imageQuality: 80,
      );
      if (picked == null || !mounted) return;
      final permanentPath = await _copyProofToPermanentStorage(picked.path);
      if (!mounted) return;
      setState(() {
        _localQrisPhotoPath = permanentPath;
      });
      if (!ref.read(terminalIdentityProvider).isSolo) {
        await _uploadQrisProofFromPath();
      }
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Gagal membuka kamera: $e')),
      );
    }
  }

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

  Future<void> _uploadQrisProofFromPath() async {
    final rawPath = (_localQrisPhotoPath ?? '').trim();
    if (rawPath.isEmpty) return;

    if (!await File(rawPath).exists()) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('File bukti QRIS tidak ditemukan.')),
      );
      return;
    }

    final url = await ref
        .read(checkoutViewModelProvider.notifier)
        .uploadQrisProof(rawPath);
    if (!mounted) return;
    if (url != null) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Bukti QRIS berhasil diunggah.')),
      );
    } else {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Gagal mengunggah bukti QRIS.')),
      );
    }
  }

  void _setCashAmount(int amount) {
    setState(() {
      _receivedAmount = amount;
      _cashController.text = amount.toString();
    });
  }

  Future<void> _completeCheckout() async {
    final checkoutState = ref.read(checkoutViewModelProvider);
    if (checkoutState.submitting) return;

    if (ref.read(terminalIdentityProvider).isTeam) {
      final cashier = ref.read(cashierProvider);
      final activeShift = ref.read(activeShiftProvider);
      final alreadyVerified = cashier.isAuthenticated &&
          cashier.id != null &&
          cashier.id!.isNotEmpty &&
          activeShift != null &&
          activeShift.userId == cashier.id;
      if (!alreadyVerified && activeShift != null) {
        final verified = await showCashierPinSelection(context);
        if (verified == null || !mounted) return;
      }
    }

    final messenger = ScaffoldMessenger.of(context);
    final navigator = Navigator.of(context);
    String? qrisProof;
    if (_paymentMethod == 'QRIS') {
      if (ref.read(terminalIdentityProvider).isSolo) {
        qrisProof = _localQrisPhotoPath?.trim().isNotEmpty == true ? _localQrisPhotoPath!.trim() : null;
      } else {
        var uploadedUrl = checkoutState.uploadedQrisProofUrl;
        if (uploadedUrl == null && _localQrisPhotoPath != null) {
          await _uploadQrisProofFromPath();
          if (!mounted) return;
          uploadedUrl = ref.read(checkoutViewModelProvider).uploadedQrisProofUrl;
        }
        if (uploadedUrl == null) {
          messenger.showSnackBar(
            const SnackBar(content: Text('Bukti QRIS wajib diunggah dari foto pembayaran.')),
          );
          return;
        }
        qrisProof = uploadedUrl;
      }
    }

    final outcome = await ref
        .read(checkoutViewModelProvider.notifier)
        .submitOrder(
          paymentMethod: _paymentMethod,
          receivedAmount: _receivedAmount,
          customerName: widget.customerName,
          qrisProof: qrisProof,
        );

    if (!mounted) return;
    if (outcome.errorMessage != null) {
      messenger.showSnackBar(SnackBar(content: Text(outcome.errorMessage!)));
      return;
    }

    final receipt = outcome.receipt;
    if (receipt == null) return;
    navigator.pop();
    navigator.pushReplacement(
      MaterialPageRoute(builder: (_) => ReceiptView(receipt: receipt)),
    );
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final itemsTotal = ref.watch(cartProvider.notifier).totalAmount.toInt();
    final identity = ref.watch(terminalIdentityProvider);
    final taxBreakdown = identity.computeTax(itemsTotal);
    final total = taxBreakdown.totalAmount;
    final checkoutState = ref.watch(checkoutViewModelProvider);
    final uploadingQrisProof = checkoutState.uploadingQrisProof;
    final submitting = checkoutState.submitting;
    final change = _receivedAmount >= total ? (_receivedAmount - total) : 0;

    return SafeArea(
      top: false,
      child: ResponsiveCenter(
        maxWidth: 520,
        child: Padding(
          padding: EdgeInsets.only(
          left: 16,
          right: 16,
          top: 12,
          bottom: 16 + MediaQuery.of(context).viewInsets.bottom,
        ),
        child: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Center(
                child: Container(
                  width: 44,
                  height: 4,
                  decoration: BoxDecoration(
                    color: AppTheme.border,
                    borderRadius: BorderRadius.circular(999),
                  ),
                ),
              ),
              const SizedBox(height: 16),
              Text(l10n.checkoutTitle, textAlign: TextAlign.center, style: AppTheme.pageTitle),
              const SizedBox(height: 16),
              Container(
                padding: const EdgeInsets.all(16),
                decoration: AppTheme.card(radius: AppTheme.radiusMd),
                child: Column(
                  children: [
                    if (taxBreakdown.taxAmount > 0) ...[
                      Row(
                        children: [
                          Expanded(child: Text('Subtotal (DPP)', style: AppTheme.meta)),
                          Text(CurrencyFormatter.format(taxBreakdown.subtotal), style: AppTheme.row),
                        ],
                      ),
                      for (final t in taxBreakdown.lines) ...[
                        const SizedBox(height: 6),
                        Row(
                          children: [
                            Expanded(
                              child: Text(
                                '${t.name} (${(t.rateBps / 100).toStringAsFixed(2).replaceAll(RegExp(r'\.?0+$'), '')}%)',
                                style: AppTheme.meta,
                              ),
                            ),
                            Text(CurrencyFormatter.format(t.amount), style: AppTheme.row),
                          ],
                        ),
                      ],
                      const SizedBox(height: 8),
                      const Divider(height: 1),
                      const SizedBox(height: 8),
                    ],
                    Row(
                      children: [
                        Expanded(child: Text(l10n.checkoutTotalDue, style: AppTheme.meta)),
                        Text(CurrencyFormatter.format(total), style: AppTheme.stat),
                      ],
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 16),
              Row(
                children: [
                  for (final method in ['CASH', 'QRIS'])
                    Expanded(
                      child: Padding(
                        padding: EdgeInsets.only(right: method == 'CASH' ? 8 : 0),
                        child: Semantics(
                          button: true,
                          selected: _paymentMethod == method,
                          label: method == 'CASH' ? l10n.checkoutCashOption : l10n.checkoutQrisOption,
                          child: Material(
                            color: _paymentMethod == method ? AppTheme.ink : AppTheme.surface,
                            shape: RoundedRectangleBorder(
                              borderRadius: BorderRadius.circular(AppTheme.radiusMd),
                              side: BorderSide(
                                color: _paymentMethod == method ? AppTheme.ink : AppTheme.border,
                              ),
                            ),
                            clipBehavior: Clip.antiAlias,
                            child: InkWell(
                              onTap: () => setState(() => _paymentMethod = method),
                              child: Container(
                                height: 48,
                                alignment: Alignment.center,
                                child: Text(
                                  method == 'CASH' ? l10n.checkoutCashOption : l10n.checkoutQrisOption,
                                  style: AppTheme.label.copyWith(
                                    fontSize: 14,
                                    color: _paymentMethod == method ? Colors.white : AppTheme.inkMuted,
                                  ),
                                ),
                              ),
                            ),
                          ),
                        ),
                      ),
                    ),
                ],
              ),
              const SizedBox(height: 16),
              if (_paymentMethod == 'CASH') ...[
                TextField(
                  controller: _cashController,
                  keyboardType: TextInputType.number,
                  decoration: InputDecoration(prefixText: 'Rp ', labelText: l10n.checkoutReceivedLabel),
                  onChanged: (val) => setState(() => _receivedAmount = CurrencyFormatter.parse(val)),
                ),
                const SizedBox(height: 8),
                Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  children: [
                    _quickAmount(l10n.checkoutExactCash, total),
                    _quickAmount('Rp 50.000', 50000),
                    _quickAmount('Rp 100.000', 100000),
                  ],
                ),
                const SizedBox(height: 12),
                Row(
                  children: [
                    Expanded(child: Text(l10n.checkoutChangeLabel, style: AppTheme.meta)),
                    Text(CurrencyFormatter.format(change), style: AppTheme.stat),
                  ],
                ),
              ] else ...[
                Container(
                  padding: const EdgeInsets.all(14),
                  decoration: BoxDecoration(
                    color: AppTheme.fill,
                    borderRadius: BorderRadius.circular(AppTheme.radiusMd),
                  ),
                  child: Row(
                    children: [
                      const Icon(Icons.info_outline, size: 18, color: AppTheme.inkMuted),
                      const SizedBox(width: 8),
                      Expanded(
                        child: Text(
                          l10n.checkoutQrisInstruction,
                          style: AppTheme.meta,
                        ),
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 12),
                if (_localQrisPhotoPath != null && File(_localQrisPhotoPath!).existsSync()) ...[
                  Stack(
                    children: [
                      ClipRRect(
                        borderRadius: BorderRadius.circular(AppTheme.radiusMd),
                        child: Image.file(
                          File(_localQrisPhotoPath!),
                          height: 120,
                          width: double.infinity,
                          fit: BoxFit.cover,
                        ),
                      ),
                      Positioned(
                        top: 6,
                        right: 6,
                        child: CircleAvatar(
                          radius: 14,
                          backgroundColor: Colors.black54,
                          child: IconButton(
                            padding: EdgeInsets.zero,
                            icon: const Icon(Icons.close, size: 16, color: Colors.white),
                            onPressed: () {
                              ref
                                  .read(checkoutViewModelProvider.notifier)
                                  .clearQrisProof();
                              setState(() {
                                _localQrisPhotoPath = null;
                              });
                            },
                          ),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 8),
                ],
                OutlinedButton.icon(
                  onPressed: uploadingQrisProof ? null : _captureQrisPhoto,
                  icon: const Icon(Icons.camera_alt_outlined, size: 18),
                  label: Text(
                    uploadingQrisProof
                        ? 'Mengunggah Foto...'
                        : (_localQrisPhotoPath == null ? 'Foto Bukti Pembayaran (Kamera)' : 'Ambil Ulang Foto'),
                  ),
                ),
              ],
              const SizedBox(height: 16),
              ElevatedButton(
                onPressed: (submitting || uploadingQrisProof) ? null : _completeCheckout,
                child: Text(uploadingQrisProof ? 'Mengunggah Bukti QRIS...' : 'Selesaikan Transaksi'),
              ),
              const SizedBox(height: 8),
              TextButton(
                onPressed: () => Navigator.of(context).pop(),
                child: Text('Batal', style: AppTheme.label.copyWith(color: AppTheme.inkMuted)),
              ),
            ],
          ),
        ),
      ),
    ),
  );
  }

  Widget _quickAmount(String label, int amount) {
    return ActionChip(
      label: Text(label, style: AppTheme.label),
      backgroundColor: AppTheme.surface,
      side: const BorderSide(color: AppTheme.border),
      onPressed: () => _setCashAmount(amount),
    );
  }
}
