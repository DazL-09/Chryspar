import 'sync_repository.dart';

class HistoryRepository {
  const HistoryRepository({required this.syncRepository});

  final SyncRepository syncRepository;

  Future<void> pullRecentHistoryAndShifts({
    required String token,
    required String storeId,
    String? deviceFingerprint,
  }) {
    return syncRepository.pullRecentHistoryAndShifts(
      token: token,
      storeId: storeId,
      deviceFingerprint: deviceFingerprint,
    );
  }
}
