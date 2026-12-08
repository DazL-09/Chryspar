/// Outlet identity from a GET /auth/me payload, ready for secure storage.
/// Returns null when the account has no store yet.
Map<String, dynamic>? storeInfoFromMe(Map<String, dynamic> me) {
  final stores = (me['stores'] as List?)?.whereType<Map>().toList() ?? const [];
  final storeId = me['storeId'];
  final store = stores.firstWhere(
    (s) => s['id'] == storeId,
    orElse: () => stores.isNotEmpty ? stores.first : const {},
  );
  final id = store['id'];
  if (id == null) return null;

  final company = me['company'];
  return {
    'id': id,
    'name': store['name'],
    'company_name': company is Map ? company['name'] : null,
  };
}
