import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../data/local/database.dart';
import '../providers/app_providers.dart';

final catalogCategoriesProvider = StreamProvider<List<LocalCategory>>((ref) {
  final db = ref.watch(databaseProvider);
  return db.select(db.localCategories).watch();
});

final catalogProductsProvider = StreamProvider<List<LocalProduct>>((ref) {
  final db = ref.watch(databaseProvider);
  return (db.select(db.localProducts)..where((tbl) => tbl.isActive.equals(true))).watch();
});

class CatalogState {
  const CatalogState({
    this.searchQuery = '',
    this.selectedCategoryName,
    this.isGridView = true,
  });

  final String searchQuery;
  final String? selectedCategoryName;
  final bool isGridView;

  CatalogState copyWith({
    String? searchQuery,
    String? selectedCategoryName,
    bool? isGridView,
    bool clearCategory = false,
  }) {
    return CatalogState(
      searchQuery: searchQuery ?? this.searchQuery,
      selectedCategoryName: clearCategory ? null : (selectedCategoryName ?? this.selectedCategoryName),
      isGridView: isGridView ?? this.isGridView,
    );
  }
}

class CatalogViewModel extends Notifier<CatalogState> {
  static const int lowStockThreshold = 5;

  @override
  CatalogState build() => const CatalogState();

  void setSearchQuery(String query) {
    state = state.copyWith(searchQuery: query.trim().toLowerCase());
  }

  void setGridView(bool isGrid) {
    state = state.copyWith(isGridView: isGrid);
  }

  void selectCategory(String? categoryName) {
    if (categoryName == null || state.selectedCategoryName == categoryName) {
      state = state.copyWith(clearCategory: true);
    } else {
      state = state.copyWith(selectedCategoryName: categoryName);
    }
  }

  List<LocalProduct> filterProducts(List<LocalProduct> all) {
    var products = all;
    if (state.selectedCategoryName != null) {
      products = products.where((p) => p.categoryName == state.selectedCategoryName).toList();
    }
    if (state.searchQuery.isNotEmpty) {
      products = products.where((p) {
        final matchName = p.name.toLowerCase().contains(state.searchQuery);
        final matchBarcode = p.barcode?.toLowerCase().contains(state.searchQuery) ?? false;
        return matchName || matchBarcode;
      }).toList();
    }
    return products;
  }

  Future<LocalProduct?> findByBarcode(String code) {
    return ref.read(databaseProvider).findProductByBarcode(code);
  }

  Future<String?> refreshCatalog() async {
    final catalogRepo = ref.read(catalogRepositoryProvider);
    final cashier = ref.read(cashierProvider);
    final pinSecurity = ref.read(pinSecurityProvider);
    final identity = ref.read(terminalIdentityProvider);
    final storeId = identity.storeId ?? '';

    if (storeId.isEmpty) {
      return 'Store ID belum tersedia.';
    }

    final token = (cashier.token != null && cashier.token!.isNotEmpty)
        ? cashier.token!
        : ((await pinSecurity.getDeviceToken()) ?? '');

    await catalogRepo.refreshCatalogFromServer(token: token, storeId: storeId);
    await catalogRepo.refreshInventoryStockFromServer(token: token, storeId: storeId);
    return null;
  }
}

final catalogViewModelProvider =
    NotifierProvider<CatalogViewModel, CatalogState>(CatalogViewModel.new);
