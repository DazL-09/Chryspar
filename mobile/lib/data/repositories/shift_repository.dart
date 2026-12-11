import 'sync_repository.dart';

class ShiftRepository {
  const ShiftRepository({required this.syncRepository});

  final SyncRepository syncRepository;

  String generateUUID() => syncRepository.generateUUID();

  Future<void> saveAndEnqueueShift({
    required String shiftId,
    required String storeId,
    required String userId,
    required String cashierName,
    required BigInt startCash,
    BigInt? actualCash,
    required String status,
    required DateTime openedAt,
    DateTime? closedAt,
    bool enqueueSync = true,
  }) {
    return syncRepository.saveAndEnqueueShift(
      shiftId: shiftId,
      storeId: storeId,
      userId: userId,
      cashierName: cashierName,
      startCash: startCash,
      actualCash: actualCash,
      status: status,
      openedAt: openedAt,
      closedAt: closedAt,
      enqueueSync: enqueueSync,
    );
  }
}
