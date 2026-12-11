import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../data/local/database.dart';
import '../providers/app_providers.dart';

final homeLowStockProvider = StreamProvider<List<LocalProduct>>((ref) {
  return ref.watch(databaseProvider).watchLowStock(5);
});

final homeHasUnsyncedProvider = StreamProvider<bool>((ref) {
  final db = ref.watch(databaseProvider);
  return db.select(db.syncOutbox).watch().map(
        (rows) => rows.any((r) => r.status == 'PENDING' || r.status == 'REJECTED'),
      );
});

class HomeViewModel extends Notifier<void> {
  @override
  void build() {}

  Future<String> refresh() async {
    final result = await ref.read(syncWorkerProvider).flushOutbox();
    final identity = ref.read(terminalIdentityProvider);
    if (!identity.isSolo) {
      final security = ref.read(pinSecurityProvider);
      final cashier = ref.read(cashierProvider);
      final token = (await security.getDeviceToken()) ?? cashier.token ?? '';
      final storeId = ((await security.getStoreInfo())?['id'] as String?) ?? identity.storeId ?? '';
      final fp = await security.getOrCreateDeviceFingerprint();
      final cashiers = await ref.read(syncRepositoryProvider).refreshStaffFromServer(
            token: token,
            storeId: storeId,
            deviceFingerprint: fp,
            storeName: identity.outletLabel,
            companyName: identity.companyLabel,
          );
      if (cashiers != null) {
        await security.saveCashiers(cashiers);
      }
    }
    await ref.read(activeShiftProvider.notifier).refreshActiveShift();
    if (!result.success) {
      return result.errorMessage ?? 'Sinkronisasi gagal.';
    }
    return result.processed > 0
        ? '${result.processed} data disinkronkan.'
        : 'Data sudah sinkron.';
  }
}

final homeViewModelProvider = NotifierProvider<HomeViewModel, void>(HomeViewModel.new);
