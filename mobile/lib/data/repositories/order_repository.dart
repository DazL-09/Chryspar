import 'sync_repository.dart';

class OrderRepository {
  const OrderRepository({required this.syncRepository});

  final SyncRepository syncRepository;

  String generateUUID() => syncRepository.generateUUID();

  Future<void> saveAndEnqueueOrder({
    required String orderId,
    required String shiftId,
    required String invoiceNumber,
    required BigInt totalAmount,
    required String paymentMethod,
    required BigInt paymentAmount,
    required BigInt changeAmount,
    String? cashierId,
    String? qrisProofUrl,
    String? customerName,
    required DateTime createdAt,
    required List<Map<String, dynamic>> items,
    bool enqueueSync = true,
  }) {
    return syncRepository.saveAndEnqueueOrder(
      orderId: orderId,
      shiftId: shiftId,
      invoiceNumber: invoiceNumber,
      totalAmount: totalAmount,
      paymentMethod: paymentMethod,
      paymentAmount: paymentAmount,
      changeAmount: changeAmount,
      cashierId: cashierId,
      qrisProofUrl: qrisProofUrl,
      customerName: customerName,
      createdAt: createdAt,
      items: items,
      enqueueSync: enqueueSync,
    );
  }
}
