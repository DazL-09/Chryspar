import 'dart:convert';
import 'dart:io';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../services/receipt_service.dart';
import '../providers/app_providers.dart';

class CheckoutOutcome {
  const CheckoutOutcome({this.receipt, this.errorMessage});

  final ReceiptData? receipt;
  final String? errorMessage;
}

class CheckoutState {
  const CheckoutState({
    this.uploadingQrisProof = false,
    this.submitting = false,
    this.uploadedQrisProofUrl,
  });

  final bool uploadingQrisProof;
  final bool submitting;
  final String? uploadedQrisProofUrl;

  CheckoutState copyWith({
    bool? uploadingQrisProof,
    bool? submitting,
    String? uploadedQrisProofUrl,
  }) {
    return CheckoutState(
      uploadingQrisProof: uploadingQrisProof ?? this.uploadingQrisProof,
      submitting: submitting ?? this.submitting,
      uploadedQrisProofUrl: uploadedQrisProofUrl ?? this.uploadedQrisProofUrl,
    );
  }
}

class CheckoutViewModel extends Notifier<CheckoutState> {
  @override
  CheckoutState build() => const CheckoutState();

  Future<String?> uploadQrisProof(String rawPath) async {
    final file = File(rawPath);
    if (!await file.exists()) return null;

    state = state.copyWith(uploadingQrisProof: true);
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

      final url = await ref.read(qrisProofRepositoryProvider).uploadQrisProof(
            token: token,
            deviceFingerprint: fp,
            fileName: fileName,
            contentType: contentType,
            dataBase64: base64Encode(bytes),
          );
      if (url != null) {
        state = state.copyWith(uploadedQrisProofUrl: url);
      }
      return url;
    } finally {
      state = state.copyWith(uploadingQrisProof: false);
    }
  }

  void clearQrisProof() {
    state = CheckoutState(
      uploadingQrisProof: state.uploadingQrisProof,
      submitting: state.submitting,
      uploadedQrisProofUrl: null,
    );
  }

  Future<CheckoutOutcome> submitOrder({
    required String paymentMethod,
    required int receivedAmount,
    String? customerName,
    String? qrisProof,
  }) async {
    if (state.submitting) return const CheckoutOutcome();

    final cart = ref.read(cartProvider);
    final itemsTotal = ref.read(cartProvider.notifier).totalAmount.toInt();
    final identity = ref.read(terminalIdentityProvider);
    final taxBreakdown = identity.computeTax(itemsTotal);
    final total = taxBreakdown.totalAmount;
    final totalBigInt = BigInt.from(total);
    final activeShift = ref.read(activeShiftProvider);
    final cashier = ref.read(cashierProvider);
    final orderRepo = ref.read(orderRepositoryProvider);

    if (activeShift == null) {
      return const CheckoutOutcome(
        errorMessage: 'Shift kasir belum dibuka! Silakan buka shift terlebih dahulu.',
      );
    }

    if (cashier.id != null &&
        cashier.id!.isNotEmpty &&
        activeShift.userId != cashier.id) {
      return CheckoutOutcome(
        errorMessage:
            'Shift aktif masih dibuka oleh ${activeShift.cashierName}. Tutup shift tersebut terlebih dahulu.',
      );
    }

    if (paymentMethod == 'CASH' && receivedAmount < total) {
      return const CheckoutOutcome(
        errorMessage: 'Uang tunai yang diterima kurang dari total belanja!',
      );
    }

    state = state.copyWith(submitting: true);
    try {
      final change = paymentMethod == 'CASH' ? (receivedAmount - total) : 0;
      final orderId = orderRepo.generateUUID();
      final now = DateTime.now();
      final invoiceNumber =
          'INV/${now.year}${now.month.toString().padLeft(2, '0')}${now.day.toString().padLeft(2, '0')}/${orderId.substring(0, 8).toUpperCase()}';

      final itemsPayload = cart.values.map((c) {
        return {
          'id': orderRepo.generateUUID(),
          'product_id': c.product.id,
          'product_name': c.product.name,
          'quantity': c.quantity,
          'unit_price': c.product.sellingPrice.toInt(),
          'subtotal': c.subtotal.toInt(),
        };
      }).toList();

      final paymentAmount = paymentMethod == 'CASH' ? receivedAmount : total;
      final receiptData = ReceiptData(
        storeName: identity.outletLabel,
        cashierName: cashier.name ?? 'Kasir',
        customerName: customerName,
        invoiceNumber: invoiceNumber,
        createdAt: now,
        paymentMethod: paymentMethod,
        subtotal: taxBreakdown.subtotal,
        taxAmount: taxBreakdown.taxAmount,
        taxLines: taxBreakdown.lines
            .map((t) => ReceiptTaxItem(name: t.name, rateBps: t.rateBps, taxMode: t.taxMode, amount: t.amount))
            .toList(),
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

      final isSolo = ref.read(terminalIdentityProvider).isSolo;
      await orderRepo.saveAndEnqueueOrder(
        orderId: orderId,
        shiftId: activeShift.id,
        invoiceNumber: invoiceNumber,
        totalAmount: totalBigInt,
        paymentMethod: paymentMethod,
        paymentAmount: BigInt.from(paymentAmount),
        changeAmount: BigInt.from(change),
        subtotal: taxBreakdown.subtotal,
        taxAmount: taxBreakdown.taxAmount,
        taxBreakdown: taxBreakdown.lines
            .map((t) => <String, dynamic>{
                  'name': t.name,
                  'rate_bps': t.rateBps,
                  'tax_mode': t.taxMode,
                  'amount': t.amount,
                })
            .toList(),
        cashierId: cashier.id,
        qrisProofUrl: paymentMethod == 'QRIS' ? qrisProof : null,
        customerName: customerName,
        createdAt: now,
        items: itemsPayload,
        enqueueSync: !isSolo,
      );

      if (!isSolo) {
        ref.read(syncWorkerProvider).flushOutbox();
      }

      ref.read(cartProvider.notifier).clear();
      return CheckoutOutcome(receipt: receiptData);
    } catch (e) {
      return CheckoutOutcome(errorMessage: 'Gagal memproses transaksi: $e');
    } finally {
      state = state.copyWith(submitting: false);
    }
  }
}

final checkoutViewModelProvider =
    NotifierProvider<CheckoutViewModel, CheckoutState>(CheckoutViewModel.new);
