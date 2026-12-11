import 'sync_repository.dart';

class CatalogRepository {
  const CatalogRepository({required this.syncRepository});

  final SyncRepository syncRepository;

  String get baseUrl => syncRepository.baseUrl;

  Future<int> refreshCatalogFromServer({
    required String token,
    required String storeId,
    DateTime? updatedSince,
  }) {
    return syncRepository.refreshCatalogFromServer(
      token: token,
      storeId: storeId,
      updatedSince: updatedSince,
    );
  }

  Future<List<Map<String, dynamic>>> refreshInventoryStockFromServer({
    required String token,
    required String storeId,
    DateTime? updatedSince,
  }) {
    return syncRepository.refreshInventoryStockFromServer(
      token: token,
      storeId: storeId,
      updatedSince: updatedSince,
    );
  }
}
