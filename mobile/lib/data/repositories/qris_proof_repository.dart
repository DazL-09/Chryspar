import 'sync_repository.dart';

class QrisProofRepository {
  const QrisProofRepository({required this.syncRepository});

  final SyncRepository syncRepository;

  Future<String?> uploadQrisProof({
    required String token,
    String? deviceFingerprint,
    required String fileName,
    required String contentType,
    required String dataBase64,
  }) {
    return syncRepository.uploadQrisProof(
      token: token,
      deviceFingerprint: deviceFingerprint,
      fileName: fileName,
      contentType: contentType,
      dataBase64: dataBase64,
    );
  }
}
