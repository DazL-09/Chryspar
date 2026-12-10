import 'dart:convert';
import 'dart:io';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:image_picker/image_picker.dart';
import '../../core/l10n/l10n_ext.dart';
import '../../core/theme/app_theme.dart';
import '../../core/utils/currency_formatter.dart';
import '../../core/utils/responsive.dart';
import '../../services/receipt_service.dart';
import '../providers/app_providers.dart';
import 'receipt_screen.dart';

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
  final TextEditingController _qrisProofController = TextEditingController();
  String? _uploadedQrisProofUrl;
  String? _localQrisPhotoPath;
  bool _uploadingQrisProof = false;
  bool _submitting = false;

  Future<void> _captureQrisPhoto() async {
    try {
      final picked = await ImagePicker().pickImage(
        source: ImageSource.camera,
        imageQuality: 80,
      );
      if (picked == null || !mounted) return;
      setState(() {
        _localQrisPhotoPath = picked.path;
        _qrisProofController.text = picked.path;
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
    _qrisProofController.dispose();
    super.dispose();
  }

  Future<void> _uploadQrisProofFromPath() async {
    final rawPath = _qrisProofController.text.trim();
    if (rawPath.isEmpty) return;

    if (rawPath.startsWith('http://') ||
        rawPath.startsWith('https://') ||
        rawPath.startsWith('/uploads/')) {
      setState(() => _uploadedQrisProofUrl = rawPath);
      return;
    }

    final file = File(rawPath);
    if (!await file.exists()) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('File bukti QRIS tidak ditemukan.')),
      );
      return;
    }

    setState(() => _uploadingQrisProof = true);
    try {
      final bytes = await file.readAsBytes();
      final lower = rawPath.toLowerCase();
      final contentType = lower.endsWith('.jpg') || lower.endsWith('.jpeg')
          ? 'image/jpeg'
          : lower.endsWith('.webp')
              ? 'image/webp'
              : 'image/png';
      final fileName = rawPath.split(Platform.pathSeparator).last;
      final pinSecurity = ref.read(pinSecurityProvider);
      final token = await pinSecurity.getDeviceToken() ?? '';
      final fp = await pinSecurity.getOrCreateDeviceFingerprint();

      final url = await ref.read(syncRepositoryProvider).uploadQrisProof(
            token: token,
            deviceFingerprint: fp,
            fileName: fileName,
            contentType: contentType,
            dataBase64: base64Encode(bytes),
          );
      if (!mounted) return;
      if (url != null) {
        setState(() {
          _uploadedQrisProofUrl = url;
          _qrisProofController.text = url;
        });
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Bukti QRIS berhasil diunggah.')),
        );
      } else {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Gagal mengunggah bukti QRIS.')),
        );
      }
    } finally {
      if (mounted) {
        setState(() => _uploadingQrisProof = false);
      }
    }
  }

  void _setCashAmount(int amount) {
    setState(() {
      _receivedAmount = amount;
      _cashController.text = amount.toString();
    });
  }

  Future<void> _completeCheckout() async {
    if (_submitting) return;

    final cart = ref.read(cartProvider);
    final totalBigInt = ref.read(cartProvider.notifier).totalAmount;
    final total = totalBigInt.toInt();
    final activeShift = ref.read(activeShiftProvider);
    final cashier = ref.read(cashierProvider);
    final syncRepo = ref.read(syncRepositoryProvider);
    final navigator = Navigator.of(context);
    final messenger = ScaffoldMessenger.of(context);

    if (activeShift == null) {
      messenger.showSnackBar(
        const SnackBar(content: Text('Shift kasir belum dibuka! Silakan buka shift terlebih dahulu.')),
      );
      return;
    }

    if (cashier.id != null &&
        cashier.id!.isNotEmpty &&
        activeShift.userId != cashier.id) {
      messenger.showSnackBar(
        SnackBar(
          content: Text(
            'Shift aktif masih dibuka oleh ${activeShift.cashierName}. Tutup shift tersebut terlebih dahulu.',
          ),
        ),
      );
      return;
    }

    if (_paymentMethod == 'CASH' && _receivedAmount < total) {
      messenger.showSnackBar(
        const SnackBar(content: Text('Uang tunai yang diterima kurang dari total belanja!')),
      );
      return;
    }

    setState(() => _submitting = true);
    try {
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

      final paymentAmount = _paymentMethod == 'CASH' ? _receivedAmount : total;
      final receiptData = ReceiptData(
        storeName: ref.read(terminalIdentityProvider).outletLabel,
        cashierName: cashier.name ?? 'Kasir',
        customerName: widget.customerName,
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

      final qrisProof = _paymentMethod == 'QRIS'
          ? (_uploadedQrisProofUrl ??
              (_qrisProofController.text.trim().isNotEmpty
                  ? _qrisProofController.text.trim()
                  : null))
          : null;

      final isSolo = ref.read(terminalIdentityProvider).isSolo;
      await syncRepo.saveAndEnqueueOrder(
        orderId: orderId,
        shiftId: activeShift.id,
        invoiceNumber: invoiceNumber,
        totalAmount: totalBigInt,
        paymentMethod: _paymentMethod,
        paymentAmount: BigInt.from(paymentAmount),
        changeAmount: BigInt.from(change),
        cashierId: cashier.id,
        qrisProofUrl: qrisProof,
        customerName: widget.customerName,
        createdAt: now,
        items: itemsPayload,
        enqueueSync: !isSolo,
      );

      if (!isSolo) {
        ref.read(syncWorkerProvider).flushOutbox();
      }

      ref.read(cartProvider.notifier).clear();

      if (!mounted) return;
      navigator.pop();
      navigator.pushReplacement(
        MaterialPageRoute(builder: (_) => ReceiptScreen(receipt: receiptData)),
      );
    } finally {
      if (mounted) {
        setState(() => _submitting = false);
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final total = ref.watch(cartProvider.notifier).totalAmount.toInt();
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
                child: Row(
                  children: [
                    Expanded(child: Text(l10n.checkoutTotalDue, style: AppTheme.meta)),
                    Text(CurrencyFormatter.format(total), style: AppTheme.stat),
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
                            onPressed: () => setState(() {
                              _localQrisPhotoPath = null;
                              _uploadedQrisProofUrl = null;
                              _qrisProofController.clear();
                            }),
                          ),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 8),
                ],
                OutlinedButton.icon(
                  onPressed: _uploadingQrisProof ? null : _captureQrisPhoto,
                  icon: const Icon(Icons.camera_alt_outlined, size: 18),
                  label: Text(
                    _uploadingQrisProof
                        ? 'Mengunggah Foto...'
                        : (_localQrisPhotoPath == null ? 'Foto Bukti Pembayaran (Kamera)' : 'Ambil Ulang Foto'),
                  ),
                ),
                const SizedBox(height: 8),
                Row(
                  children: [
                    Expanded(
                      child: TextField(
                        controller: _qrisProofController,
                        decoration: const InputDecoration(
                          labelText: 'Bukti QRIS (Opsional)',
                          hintText: 'Path file foto atau URL bukti',
                        ),
                      ),
                    ),
                    const SizedBox(width: 8),
                    OutlinedButton(
                      onPressed: _uploadingQrisProof ? null : _uploadQrisProofFromPath,
                      style: OutlinedButton.styleFrom(minimumSize: const Size(84, 52)),
                      child: Text(_uploadingQrisProof ? '...' : 'Unggah'),
                    ),
                  ],
                ),
              ],
              const SizedBox(height: 16),
              ElevatedButton(
                onPressed: _submitting ? null : _completeCheckout,
                child: const Text('Selesaikan Transaksi'),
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
