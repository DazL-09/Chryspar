import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile_scanner/mobile_scanner.dart';

import '../../core/l10n/l10n_ext.dart';
import '../../core/theme/app_theme.dart';
import '../../core/utils/currency_formatter.dart';
import '../../core/utils/responsive.dart';
import '../../data/local/database.dart';
import '../providers/app_providers.dart';
import '../viewmodels/catalog_viewmodel.dart';
import '../widgets/app_ui.dart';

class PosCatalogView extends ConsumerWidget {
  const PosCatalogView({super.key});

  Future<void> _refreshCatalog(BuildContext context, WidgetRef ref) async {
    try {
      final err = await ref
          .read(catalogViewModelProvider.notifier)
          .refreshCatalog();
      if (!context.mounted) return;
      showAppSnackBar(context, err ?? 'Katalog produk & stok diperbarui.');
    } catch (e) {
      if (context.mounted) {
        showAppSnackBar(context, 'Gagal memperbarui katalog: $e');
      }
    }
  }

  Future<void> _openBarcodeScanner(BuildContext context, WidgetRef ref) async {
    final code = await showDialog<String>(
      context: context,
      builder: (_) => const _BarcodeScannerDialog(),
    );
    if (code == null || !context.mounted) return;

    final vm = ref.read(catalogViewModelProvider.notifier);
    final product = await vm.findByBarcode(code);
    if (!context.mounted) return;
    if (product != null) {
      ref.read(cartProvider.notifier).addProduct(product);
      showAppSnackBar(context, 'Ditambahkan: ${product.name}');
    } else {
      vm.setSearchQuery(code);
      showAppSnackBar(context, 'Barcode $code tidak ditemukan di katalog lokal');
    }
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final catalogState = ref.watch(catalogViewModelProvider);
    final vm = ref.read(catalogViewModelProvider.notifier);
    final categoriesAsync = ref.watch(catalogCategoriesProvider);
    final productsAsync = ref.watch(catalogProductsProvider);
    final initialSyncInProgress = ref.watch(initialSyncInProgressProvider);
    final isSolo = ref.watch(terminalIdentityProvider).isSolo;

    final content = Column(
      children: [
        Container(
          padding: const EdgeInsets.fromLTRB(16, 16, 16, 12),
          decoration: const BoxDecoration(
            color: AppTheme.canvas,
            border: Border(bottom: BorderSide(color: AppTheme.border)),
          ),
          child: Column(
            children: [
              Row(
                children: [
                  Expanded(
                    child: TextField(
                      onChanged: vm.setSearchQuery,
                      decoration: InputDecoration(
                        hintText: l10n.catalogSearchHint,
                        prefixIcon: const Icon(
                          Icons.search,
                          size: 20,
                          color: AppTheme.inkMuted,
                        ),
                        contentPadding: const EdgeInsets.symmetric(
                          vertical: 14,
                        ),
                        border: OutlineInputBorder(
                          borderRadius: BorderRadius.circular(999),
                          borderSide: const BorderSide(color: AppTheme.border),
                        ),
                        enabledBorder: OutlineInputBorder(
                          borderRadius: BorderRadius.circular(999),
                          borderSide: const BorderSide(color: AppTheme.border),
                        ),
                        focusedBorder: OutlineInputBorder(
                          borderRadius: BorderRadius.circular(999),
                          borderSide: const BorderSide(color: AppTheme.ink),
                        ),
                      ),
                    ),
                  ),
                  const SizedBox(width: 8),
                  Semantics(
                    button: true,
                    label: l10n.catalogScan,
                    child: Material(
                      color: AppTheme.ink,
                      borderRadius: BorderRadius.circular(AppTheme.radiusMd),
                      clipBehavior: Clip.antiAlias,
                      child: InkWell(
                        onTap: () => _openBarcodeScanner(context, ref),
                        child: Container(
                          height: 48,
                          padding: const EdgeInsets.symmetric(horizontal: 12),
                          child: Row(
                            children: [
                              const Icon(
                                Icons.qr_code_scanner,
                                size: 20,
                                color: Colors.white,
                              ),
                              const SizedBox(width: 4),
                              Text(
                                l10n.catalogScan,
                                style: AppTheme.label.copyWith(
                                  color: Colors.white,
                                ),
                              ),
                            ],
                          ),
                        ),
                      ),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 12),
              Builder(
                builder: (context) {
                  final categories = categoriesAsync.value ?? [];
                  return Row(
                    children: [
                      Expanded(
                        child: SizedBox(
                          height: 36,
                          child: ListView(
                            scrollDirection: Axis.horizontal,
                            children: [
                              _categoryPill(
                                l10n.catalogAll,
                                selected:
                                    catalogState.selectedCategoryName == null,
                                onTap: () => vm.selectCategory(null),
                              ),
                              for (final cat in categories)
                                _categoryPill(
                                  cat.name,
                                  selected:
                                      catalogState.selectedCategoryName ==
                                      cat.name,
                                  onTap: () => vm.selectCategory(cat.name),
                                ),
                              if ((categoriesAsync.isLoading &&
                                      categoriesAsync.value == null) ||
                                  (initialSyncInProgress &&
                                      categories.isEmpty))
                                for (var i = 0; i < 3; i++)
                                  const Padding(
                                    padding: EdgeInsets.only(right: 8),
                                    child: SkeletonBox(
                                      width: 64,
                                      height: 36,
                                      radius: AppTheme.radiusSm,
                                    ),
                                  ),
                            ],
                          ),
                        ),
                      ),
                      const SizedBox(width: 8),
                      Container(
                        padding: const EdgeInsets.all(3),
                        decoration: BoxDecoration(
                          color: AppTheme.surface,
                          borderRadius: BorderRadius.circular(10),
                          border: Border.all(color: AppTheme.border),
                        ),
                        child: Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            _viewToggleBtn(
                              icon: Icons.grid_view_rounded,
                              active: catalogState.isGridView,
                              onTap: () => vm.setGridView(true),
                            ),
                            _viewToggleBtn(
                              icon: Icons.view_list_rounded,
                              active: !catalogState.isGridView,
                              onTap: () => vm.setGridView(false),
                            ),
                          ],
                        ),
                      ),
                    ],
                  );
                },
              ),
            ],
          ),
        ),
        Expanded(
          child: productsAsync.when(
            loading: () => catalogState.isGridView
                ? _productGridSkeleton()
                : _productListSkeleton(),
            error: (e, _) => Center(child: Text('$e')),
            data: (allProducts) {
              if (initialSyncInProgress && allProducts.isEmpty) {
                return catalogState.isGridView
                    ? _productGridSkeleton()
                    : _productListSkeleton();
              }
              final products = vm.filterProducts(allProducts);
              final listContent = products.isEmpty
                  ? (isSolo
                        ? EmptyState(
                            message: l10n.catalogEmpty,
                            icon: Icons.inventory_2_outlined,
                          )
                        : ListView(
                            physics: const AlwaysScrollableScrollPhysics(),
                            children: [
                              const SizedBox(height: 80),
                              EmptyState(
                                message: l10n.catalogEmpty,
                                icon: Icons.inventory_2_outlined,
                              ),
                            ],
                          ))
                  : catalogState.isGridView
                  ? LayoutBuilder(
                      builder: (context, constraints) => GridView.builder(
                        physics: isSolo
                            ? null
                            : const AlwaysScrollableScrollPhysics(),
                        padding: const EdgeInsets.all(16),
                        gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(
                          crossAxisCount: Responsive.gridColumns(
                            constraints.maxWidth,
                          ),
                          mainAxisExtent: 232,
                          crossAxisSpacing: 12,
                          mainAxisSpacing: 12,
                        ),
                        itemCount: products.length,
                        itemBuilder: (context, index) {
                          final product = products[index];
                          final cartItems = ref.watch(cartProvider);
                          final cartQty = cartItems[product.id]?.quantity ?? 0;
                          return FadeIn(
                            index: index,
                            child: _ProductCard(
                              product: product,
                              lowStock:
                                  product.currentStock <=
                                  CatalogViewModel.lowStockThreshold,
                              cartQty: cartQty,
                              onAdd: () => ref
                                  .read(cartProvider.notifier)
                                  .addProduct(product),
                              onDecrement: () => ref
                                  .read(cartProvider.notifier)
                                  .updateQuantity(product.id, cartQty - 1),
                              onIncrement: () => ref
                                  .read(cartProvider.notifier)
                                  .updateQuantity(product.id, cartQty + 1),
                            ),
                          );
                        },
                      ),
                    )
                  : ListView.separated(
                      physics: isSolo
                          ? null
                          : const AlwaysScrollableScrollPhysics(),
                      padding: const EdgeInsets.all(16),
                      itemCount: products.length,
                      separatorBuilder: (_, _) => const SizedBox(height: 10),
                      itemBuilder: (context, index) {
                        final product = products[index];
                        final cartItems = ref.watch(cartProvider);
                        final cartQty = cartItems[product.id]?.quantity ?? 0;
                        return FadeIn(
                          index: index,
                          child: _ProductListTile(
                            product: product,
                            lowStock:
                                product.currentStock <=
                                CatalogViewModel.lowStockThreshold,
                            cartQty: cartQty,
                            onAdd: () => ref
                                .read(cartProvider.notifier)
                                .addProduct(product),
                            onDecrement: () => ref
                                .read(cartProvider.notifier)
                                .updateQuantity(product.id, cartQty - 1),
                            onIncrement: () => ref
                                .read(cartProvider.notifier)
                                .updateQuantity(product.id, cartQty + 1),
                          ),
                        );
                      },
                    );

              return listContent;
            },
          ),
        ),
      ],
    );

    if (isSolo) {
      return content;
    }
    return PullSpaceRefreshIndicator(
      onRefresh: () => _refreshCatalog(context, ref),
      child: content,
    );
  }

  Widget _productGridSkeleton() {
    return LayoutBuilder(
      builder: (context, constraints) {
        final cols = Responsive.gridColumns(constraints.maxWidth);
        return GridView.builder(
          physics: const NeverScrollableScrollPhysics(),
          padding: const EdgeInsets.all(16),
          gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(
            crossAxisCount: cols,
            mainAxisExtent: 232,
            crossAxisSpacing: 12,
            mainAxisSpacing: 12,
          ),
          itemCount: cols,
          itemBuilder: (context, index) => FadeIn(
            index: index,
            child: Container(
              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
              decoration: BoxDecoration(
                color: AppTheme.surface,
                borderRadius: BorderRadius.circular(12),
                border: Border.all(color: AppTheme.border),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  const Expanded(child: SkeletonBox(radius: AppTheme.radiusSm)),
                  const SizedBox(height: 10),
                  const Align(
                    alignment: Alignment.centerLeft,
                    child: FractionallySizedBox(
                      widthFactor: 0.7,
                      child: SkeletonBox(height: 13),
                    ),
                  ),
                  const SizedBox(height: 8),
                  const Align(
                    alignment: Alignment.centerLeft,
                    child: FractionallySizedBox(
                      widthFactor: 0.55,
                      child: SkeletonBox(height: 13),
                    ),
                  ),
                  const SizedBox(height: 8),
                  const Align(
                    alignment: Alignment.centerRight,
                    child: SkeletonBox(width: 40, height: 40, radius: 999),
                  ),
                ],
              ),
            ),
          ),
        );
      },
    );
  }

  Widget _productListSkeleton() {
    return ListView.separated(
      physics: const NeverScrollableScrollPhysics(),
      padding: const EdgeInsets.all(16),
      itemCount: 1,
      separatorBuilder: (_, _) => const SizedBox(height: 10),
      itemBuilder: (context, index) => FadeIn(
        index: index,
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
          decoration: BoxDecoration(
            color: AppTheme.surface,
            borderRadius: BorderRadius.circular(12),
            border: Border.all(color: AppTheme.border),
          ),
          child: const Row(
            children: [
              SkeletonBox(width: 56, height: 56, radius: AppTheme.radiusSm),
              SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Align(
                      alignment: Alignment.centerLeft,
                      child: FractionallySizedBox(
                        widthFactor: 0.6,
                        child: SkeletonBox(height: 14),
                      ),
                    ),
                    SizedBox(height: 6),
                    Row(
                      children: [
                        SkeletonBox(width: 70, height: 12),
                        SizedBox(width: 8),
                        SkeletonBox(width: 44, height: 18, radius: 999),
                      ],
                    ),
                  ],
                ),
              ),
              SizedBox(width: 8),
              SkeletonBox(width: 32, height: 32, radius: 999),
            ],
          ),
        ),
      ),
    );
  }

  Widget _viewToggleBtn({
    required IconData icon,
    required bool active,
    required VoidCallback onTap,
  }) {
    return GestureDetector(
      onTap: onTap,
      child: Container(
        width: 30,
        height: 28,
        alignment: Alignment.center,
        decoration: BoxDecoration(
          color: active ? AppTheme.ink : Colors.transparent,
          borderRadius: BorderRadius.circular(7),
        ),
        child: Icon(
          icon,
          size: 18,
          color: active ? Colors.white : AppTheme.inkMuted,
        ),
      ),
    );
  }

  Widget _categoryPill(
    String label, {
    required bool selected,
    required VoidCallback onTap,
  }) {
    return Padding(
      padding: const EdgeInsets.only(right: 8),
      child: GestureDetector(
        onTap: onTap,
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 14),
          alignment: Alignment.center,
          decoration: BoxDecoration(
            color: selected ? AppTheme.ink : AppTheme.surface,
            borderRadius: BorderRadius.circular(AppTheme.radiusSm),
            border: Border.all(
              color: selected ? AppTheme.ink : AppTheme.border,
            ),
          ),
          child: Text(
            label,
            style: AppTheme.label.copyWith(
              color: selected ? Colors.white : AppTheme.inkMuted,
            ),
          ),
        ),
      ),
    );
  }
}

class _ProductCard extends StatelessWidget {
  const _ProductCard({
    required this.product,
    required this.lowStock,
    required this.cartQty,
    required this.onAdd,
    required this.onDecrement,
    required this.onIncrement,
  });

  final LocalProduct product;
  final bool lowStock;
  final int cartQty;
  final VoidCallback onAdd;
  final VoidCallback onDecrement;
  final VoidCallback onIncrement;

  @override
  Widget build(BuildContext context) {
    final inCart = cartQty > 0;
    return PressableScale(
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
        decoration: BoxDecoration(
          color: AppTheme.surface,
          borderRadius: BorderRadius.circular(12),
          border: Border.all(
            color: inCart ? AppTheme.ink : AppTheme.border,
            width: inCart ? 1.5 : 1,
          ),
        ),
        child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Expanded(
            child: Stack(
              children: [
                Positioned.fill(
                  child: ProductVisual(
                    name: product.name,
                    imageUrl: product.imageUrl,
                    lowStock: lowStock,
                  ),
                ),
                Positioned(
                  top: 8,
                  right: 8,
                  child: StockPillBadge(
                    stock: product.currentStock,
                    lowStock: lowStock,
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 10),
          Text(
            product.name,
            maxLines: 2,
            overflow: TextOverflow.ellipsis,
            style: AppTheme.row.copyWith(
              fontSize: 13,
              fontWeight: FontWeight.w600,
            ),
          ),
          const SizedBox(height: 8),
          Text(
            CurrencyFormatter.formatBigInt(product.sellingPrice),
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: AppTheme.row.copyWith(
              fontSize: 13,
              fontWeight: FontWeight.w600,
            ),
          ),
          const SizedBox(height: 8),
          Align(
            alignment: Alignment.centerRight,
            child: QtyStepperControl(
              qty: cartQty,
              onAdd: onAdd,
              onDecrement: onDecrement,
              onIncrement: onIncrement,
            ),
          ),
        ],
      ),
    ),
    );
  }
}

class _ProductListTile extends StatelessWidget {
  const _ProductListTile({
    required this.product,
    required this.lowStock,
    required this.cartQty,
    required this.onAdd,
    required this.onDecrement,
    required this.onIncrement,
  });

  final LocalProduct product;
  final bool lowStock;
  final int cartQty;
  final VoidCallback onAdd;
  final VoidCallback onDecrement;
  final VoidCallback onIncrement;

  @override
  Widget build(BuildContext context) {
    final inCart = cartQty > 0;
    return PressableScale(
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
        decoration: BoxDecoration(
          color: AppTheme.surface,
          borderRadius: BorderRadius.circular(12),
          border: Border.all(
            color: inCart ? AppTheme.ink : AppTheme.border,
            width: inCart ? 1.5 : 1,
          ),
        ),
        child: Row(
        children: [
          SizedBox(
            width: 56,
            height: 56,
            child: ProductVisual(
              name: product.name,
              imageUrl: product.imageUrl,
              lowStock: lowStock,
            ),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  product.name,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: AppTheme.row.copyWith(fontWeight: FontWeight.w600),
                ),
                const SizedBox(height: 4),
                Row(
                  children: [
                    Text(
                      CurrencyFormatter.formatBigInt(product.sellingPrice),
                      style: AppTheme.meta.copyWith(
                        color: AppTheme.ink,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                    const SizedBox(width: 8),
                    StockPillBadge(
                      stock: product.currentStock,
                      lowStock: lowStock,
                    ),
                  ],
                ),
              ],
            ),
          ),
          const SizedBox(width: 8),
          QtyStepperControl(
            qty: cartQty,
            onAdd: onAdd,
            onDecrement: onDecrement,
            onIncrement: onIncrement,
          ),
        ],
      ),
    ),
    );
  }
}

class _BarcodeScannerDialog extends StatefulWidget {
  const _BarcodeScannerDialog();

  @override
  State<_BarcodeScannerDialog> createState() => _BarcodeScannerDialogState();
}

class _BarcodeScannerDialogState extends State<_BarcodeScannerDialog> {
  final MobileScannerController _controller = MobileScannerController();
  bool _handled = false;

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      title: const Text('Scan Barcode Produk'),
      content: SizedBox(
        width: 320,
        height: 280,
        child: ClipRRect(
          borderRadius: BorderRadius.circular(AppTheme.radiusMd),
          child: MobileScanner(
            controller: _controller,
            errorBuilder: (context, error, child) => Center(
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Text(
                      'Kamera gagal (${error.errorCode.name}): ${error.errorDetails?.message ?? 'Periksa izin kamera.'}',
                      textAlign: TextAlign.center,
                      style: AppTheme.body.copyWith(color: AppTheme.danger),
                    ),
                    const SizedBox(height: 10),
                    OutlinedButton(
                      onPressed: () => _controller.start(),
                      child: const Text('Coba Lagi'),
                    ),
                  ],
                ),
              ),
            ),
            onDetect: (capture) {
              if (_handled) return;
              final barcodes = capture.barcodes;
              if (barcodes.isEmpty) return;
              final code = barcodes.first.rawValue?.trim();
              if (code == null || code.isEmpty) return;
              _handled = true;
              Navigator.of(context).pop(code);
            },
          ),
        ),
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.of(context).pop(),
          child: const Text('Tutup'),
        ),
      ],
    );
  }
}
