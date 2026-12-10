import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile_scanner/mobile_scanner.dart';
import '../../core/l10n/l10n_ext.dart';
import '../../core/theme/app_theme.dart';
import '../../core/utils/currency_formatter.dart';
import '../../core/utils/responsive.dart';
import '../../data/local/database.dart';
import '../providers/app_providers.dart';
import '../widgets/app_ui.dart';

class PosCatalogScreen extends ConsumerStatefulWidget {
  const PosCatalogScreen({super.key});

  @override
  ConsumerState<PosCatalogScreen> createState() => _PosCatalogScreenState();
}

class _PosCatalogScreenState extends ConsumerState<PosCatalogScreen> {
  String _searchQuery = '';
  String? _selectedCategoryName;

  static const int lowStockThreshold = 5;

  Future<void> _refreshCatalog() async {
    final syncRepo = ref.read(syncRepositoryProvider);
    final cashier = ref.read(cashierProvider);
    final pinSecurity = ref.read(pinSecurityProvider);
    final identity = ref.read(terminalIdentityProvider);
    final storeId = identity.storeId ?? '';

    try {
      final token = (cashier.token != null && cashier.token!.isNotEmpty)
          ? cashier.token!
          : ((await pinSecurity.getDeviceToken()) ?? '');
      if (storeId.isEmpty) {
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(content: Text('Store ID belum tersedia.')),
          );
        }
        return;
      }
      await syncRepo.refreshCatalogFromServer(
        token: token,
        storeId: storeId,
      );
      await syncRepo.refreshInventoryStockFromServer(
        token: token,
        storeId: storeId,
      );
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Katalog produk & stok diperbarui.')),
        );
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Gagal memperbarui katalog: $e')),
        );
      }
    }
  }

  Future<void> _openBarcodeScanner(AppDatabase db) async {
    final code = await showDialog<String>(
      context: context,
      builder: (_) => const _BarcodeScannerDialog(),
    );
    if (code == null || !mounted) return;

    final product = await db.findProductByBarcode(code);
    if (!mounted) return;
    if (product != null) {
      ref.read(cartProvider.notifier).addProduct(product);
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Ditambahkan: ${product.name}')),
      );
    } else {
      setState(() => _searchQuery = code.toLowerCase());
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Barcode $code tidak ditemukan di katalog lokal')),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final db = ref.watch(databaseProvider);
    final isSolo = ref.watch(terminalIdentityProvider).isSolo;

    return Column(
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
                      onChanged: (val) => setState(() => _searchQuery = val.trim().toLowerCase()),
                      decoration: InputDecoration(
                        hintText: l10n.catalogSearchHint,
                        prefixIcon: const Icon(Icons.search, size: 20, color: AppTheme.inkMuted),
                        contentPadding: const EdgeInsets.symmetric(vertical: 14),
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
                        onTap: () => _openBarcodeScanner(db),
                        child: Container(
                          height: 48,
                          padding: const EdgeInsets.symmetric(horizontal: 12),
                          child: Row(
                            children: [
                              const Icon(Icons.qr_code_scanner, size: 20, color: Colors.white),
                              const SizedBox(width: 4),
                              Text(
                                l10n.catalogScan,
                                style: AppTheme.label.copyWith(color: Colors.white),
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
              StreamBuilder<List<LocalCategory>>(
                stream: db.select(db.localCategories).watch(),
                builder: (context, snapshot) {
                  final categories = snapshot.data ?? [];
                  return SizedBox(
                    height: 36,
                    child: ListView(
                      scrollDirection: Axis.horizontal,
                      children: [
                        _categoryPill(l10n.catalogAll, selected: _selectedCategoryName == null, onTap: () {
                          setState(() => _selectedCategoryName = null);
                        }),
                        for (final cat in categories)
                          _categoryPill(cat.name, selected: _selectedCategoryName == cat.name, onTap: () {
                            setState(() {
                              _selectedCategoryName = _selectedCategoryName == cat.name ? null : cat.name;
                            });
                          }),
                      ],
                    ),
                  );
                },
              ),
            ],
          ),
        ),
        Expanded(
          child: StreamBuilder<List<LocalProduct>>(
            stream: (db.select(db.localProducts)..where((tbl) => tbl.isActive.equals(true))).watch(),
            builder: (context, snapshot) {
              if (!snapshot.hasData) {
                return const Center(child: CircularProgressIndicator());
              }

              var products = snapshot.data!;
              if (_selectedCategoryName != null) {
                products = products.where((p) => p.categoryName == _selectedCategoryName).toList();
              }
              if (_searchQuery.isNotEmpty) {
                products = products.where((p) {
                  final matchName = p.name.toLowerCase().contains(_searchQuery);
                  final matchBarcode = p.barcode?.toLowerCase().contains(_searchQuery) ?? false;
                  return matchName || matchBarcode;
                }).toList();
              }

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
                  : LayoutBuilder(
                      builder: (context, constraints) => GridView.builder(
                        physics: isSolo ? null : const AlwaysScrollableScrollPhysics(),
                        padding: const EdgeInsets.all(16),
                        gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(
                          crossAxisCount: Responsive.gridColumns(constraints.maxWidth),
                          mainAxisExtent: 187,
                          crossAxisSpacing: 12,
                          mainAxisSpacing: 12,
                        ),
                        itemCount: products.length,
                        itemBuilder: (context, index) {
                          final product = products[index];
                          final cartItems = ref.watch(cartProvider);
                          final cartQty = cartItems[product.id]?.quantity ?? 0;
                          final inCart = cartQty > 0;
                          return _ProductCard(
                            product: product,
                            lowStock: product.currentStock <= lowStockThreshold,
                            inCart: inCart,
                            onToggleCart: () {
                              if (inCart) {
                                ref.read(cartProvider.notifier).updateQuantity(product.id, cartQty - 1);
                              } else {
                                ref.read(cartProvider.notifier).addProduct(product);
                              }
                            },
                          );
                        },
                      ),
                    );

              if (isSolo) {
                return listContent;
              }
              return RefreshIndicator(
                onRefresh: _refreshCatalog,
                child: listContent,
              );
            },
          ),
        ),
      ],
    );
  }

  Widget _categoryPill(String label, {required bool selected, required VoidCallback onTap}) {
    return Padding(
      padding: const EdgeInsets.only(right: 8),
      child: GestureDetector(
        onTap: onTap,
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 16),
          alignment: Alignment.center,
          decoration: BoxDecoration(
            color: selected ? AppTheme.ink : AppTheme.surface,
            borderRadius: BorderRadius.circular(999),
            border: Border.all(color: selected ? AppTheme.ink : AppTheme.border),
          ),
          child: Text(
            label,
            style: AppTheme.label.copyWith(color: selected ? Colors.white : AppTheme.inkMuted),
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
    required this.inCart,
    required this.onToggleCart,
  });

  final LocalProduct product;
  final bool lowStock;
  final bool inCart;
  final VoidCallback onToggleCart;

  @override
  Widget build(BuildContext context) {
    return Container(
      decoration: AppTheme.card(
        color: lowStock ? AppTheme.warnSoft : AppTheme.surface,
        radius: AppTheme.radiusMd,
        borderColor: inCart
            ? AppTheme.success
            : (lowStock ? AppTheme.warn : AppTheme.border),
      ),
      clipBehavior: Clip.antiAlias,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          SizedBox(
            height: 137,
            child: Padding(
              padding: const EdgeInsets.fromLTRB(8, 8, 8, 8),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Expanded(
                    child: Stack(
                      children: [
                        Positioned.fill(
                          child: ProductThumb(
                            size: double.infinity,
                            lowStock: lowStock,
                            imageUrl: product.imageUrl,
                          ),
                        ),
                        Positioned(
                          top: 8,
                          right: 8,
                          child: Container(
                            padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                            decoration: BoxDecoration(
                              color: lowStock ? AppTheme.warnSoft : AppTheme.surface,
                              borderRadius: BorderRadius.circular(999),
                              border: Border.all(color: lowStock ? AppTheme.warn : AppTheme.border),
                            ),
                            child: Text(
                              '${product.currentStock} Unit',
                              style: AppTheme.label.copyWith(
                                color: lowStock ? AppTheme.warn : AppTheme.ink,
                              ),
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 6),
                  Text(
                    product.name,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: AppTheme.row,
                  ),
                ],
              ),
            ),
          ),
          Container(
            height: 48,
            padding: const EdgeInsets.symmetric(horizontal: 12),
            decoration: const BoxDecoration(color: AppTheme.fill),
            child: Row(
              children: [
                Expanded(
                  child: Text(
                    CurrencyFormatter.formatBigInt(product.sellingPrice),
                    style: AppTheme.row,
                  ),
                ),
                GestureDetector(
                  onTap: onToggleCart,
                  child: Container(
                    width: 36,
                    height: 36,
                    decoration: BoxDecoration(
                      color: inCart ? AppTheme.success : AppTheme.ink,
                      shape: BoxShape.circle,
                    ),
                    child: Icon(
                      inCart ? Icons.remove : Icons.add,
                      color: Colors.white,
                      size: 20,
                    ),
                  ),
                ),
              ],
            ),
          ),
        ],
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
