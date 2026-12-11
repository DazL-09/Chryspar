import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../data/local/database.dart';
import '../providers/app_providers.dart';

class HistoryState {
  const HistoryState({
    this.filterIndex = 0,
    this.query = '',
  });

  final int filterIndex;
  final String query;

  HistoryState copyWith({
    int? filterIndex,
    String? query,
  }) {
    return HistoryState(
      filterIndex: filterIndex ?? this.filterIndex,
      query: query ?? this.query,
    );
  }
}

class HistoryViewModel extends Notifier<HistoryState> {
  @override
  HistoryState build() => const HistoryState();

  void setFilterIndex(int index) {
    state = state.copyWith(filterIndex: index);
  }

  void setQuery(String query) {
    state = state.copyWith(query: query.trim().toLowerCase());
  }

  List<LocalOrder> filterOrders(List<LocalOrder> all) {
    var orders = all;
    if (state.filterIndex == 1) orders = all.where((o) => o.isSynced).toList();
    if (state.filterIndex == 2) orders = all.where((o) => !o.isSynced).toList();
    if (state.query.isNotEmpty) {
      orders = orders
          .where((o) =>
              o.invoiceNumber.toLowerCase().contains(state.query) ||
              o.paymentMethod.toLowerCase().contains(state.query))
          .toList();
    }
    return orders;
  }

  Future<String> refresh() async {
    final result = await ref.read(syncWorkerProvider).flushOutbox();
    final identity = ref.read(terminalIdentityProvider);
    if (!identity.isSolo) {
      final security = ref.read(pinSecurityProvider);
      final cashier = ref.read(cashierProvider);
      final token = (await security.getDeviceToken()) ?? cashier.token ?? '';
      final storeId = ((await security.getStoreInfo())?['id'] as String?) ?? identity.storeId ?? '';
      final fp = await security.getOrCreateDeviceFingerprint();
      if (token.isNotEmpty && storeId.isNotEmpty) {
        await ref.read(historyRepositoryProvider).pullRecentHistoryAndShifts(
              token: token,
              storeId: storeId,
              deviceFingerprint: fp,
            );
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

final historyViewModelProvider =
    NotifierProvider<HistoryViewModel, HistoryState>(HistoryViewModel.new);
