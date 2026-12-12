import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:image_picker/image_picker.dart';
import 'package:uuid/uuid.dart';

import '../../core/l10n/l10n_ext.dart';
import '../../core/theme/app_theme.dart';
import '../../core/utils/currency_formatter.dart';
import '../../core/utils/responsive.dart';
import '../../data/local/database.dart';
import '../providers/app_providers.dart';
import '../widgets/app_ui.dart';

class InventoryView extends ConsumerStatefulWidget {
  const InventoryView({super.key});

  @override
  ConsumerState<InventoryView> createState() => _InventoryViewState();
}

class _InventoryViewState extends ConsumerState<InventoryView> {
  int _filterIndex = 0;
  String _query = '';

  Future<void> _openSoloProductModal(
    AppDatabase db, {
    LocalProduct? existing,
  }) async {
    await showAdaptiveSheet<void>(
      context: context,
      builder: (_) => _SoloProductModal(db: db, existing: existing),
    );
  }

  Future<void> _openSoloStockModal(AppDatabase db, LocalProduct product) async {
    await showDialog(
      context: context,
      builder: (_) => _SoloStockDialog(db: db, product: product),
    );
  }

  Future<void> _refreshCatalog() async {
    final catalogRepo = ref.read(catalogRepositoryProvider);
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
      await catalogRepo.refreshCatalogFromServer(
        token: token,
        storeId: storeId,
      );
      await catalogRepo.refreshInventoryStockFromServer(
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

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final db = ref.watch(databaseProvider);
    final identity = ref.watch(terminalIdentityProvider);
    final outletLabel = identity.outletLabel;
    final isSolo = identity.isSolo;

    return StreamBuilder<List<LocalProduct>>(
      stream: (db.select(
        db.localProducts,
      )..where((tbl) => tbl.isActive.equals(true))).watch(),
      builder: (context, snapshot) {
        final isInitialLoading =
            snapshot.connectionState == ConnectionState.waiting &&
            !snapshot.hasData;
        final all = snapshot.data ?? [];
        final lowStock = all.where((p) => p.currentStock <= 5).toList();
        final categories =
            all
                .map((p) => p.categoryName)
                .whereType<String>()
                .where((name) => name.isNotEmpty)
                .toSet()
                .toList()
              ..sort();
        final filterIndex = _filterIndex.clamp(0, categories.length + 1);
        var products = switch (filterIndex) {
          1 => lowStock,
          > 1 =>
            all
                .where((p) => p.categoryName == categories[filterIndex - 2])
                .toList(),
          _ => all,
        };
        if (_query.isNotEmpty) {
          products = products.where((p) {
            return p.name.toLowerCase().contains(_query) ||
                (p.barcode?.toLowerCase().contains(_query) ?? false);
          }).toList();
        }

        return Column(
          children: [
            DarkHeader(
              eyebrow: outletLabel.toUpperCase(),
              title: l10n.inventoryTitle,
              trailing: isSolo
                  ? Semantics(
                      button: true,
                      label: l10n.a11yAddProduct,
                      child: Material(
                        color: AppTheme.inkBorder,
                        borderRadius: BorderRadius.circular(999),
                        clipBehavior: Clip.antiAlias,
                        child: InkWell(
                          onTap: () => _openSoloProductModal(db),
                          child: Container(
                            constraints: const BoxConstraints(minHeight: 48),
                            padding: const EdgeInsets.symmetric(
                              horizontal: 14,
                              vertical: 10,
                            ),
                            child: Row(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                const Icon(
                                  Icons.add,
                                  size: 16,
                                  color: Colors.white,
                                ),
                                const SizedBox(width: 6),
                                Text(
                                  l10n.inventoryAddProduct,
                                  style: AppTheme.label.copyWith(
                                    color: Colors.white,
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ),
                      ),
                    )
                  : null,
              stats: [
                DarkStat(
                  label: l10n.inventoryActiveSkus,
                  value: '${all.length}',
                ),
                DarkStat(
                  label: l10n.inventoryLowStock,
                  value: l10n.inventoryLowStockCount(lowStock.length),
                  valueColor: AppTheme.warn,
                ),
              ],
            ),
            Padding(
              padding: const EdgeInsets.all(16),
              child: TextField(
                onChanged: (val) =>
                    setState(() => _query = val.trim().toLowerCase()),
                decoration: InputDecoration(
                  hintText: l10n.inventorySearchHint,
                  prefixIcon: const Icon(
                    Icons.search,
                    size: 20,
                    color: AppTheme.inkMuted,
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
            PillTabs(
              labels: [
                l10n.inventoryFilterAll,
                l10n.inventoryFilterLowStock,
                ...categories,
              ],
              selectedIndex: filterIndex,
              onSelected: (index) => setState(() => _filterIndex = index),
            ),
            const SizedBox(height: 12),
            Expanded(
              child: Builder(
                builder: (context) {
                  final listContent = isInitialLoading
                      ? LayoutBuilder(
                          builder: (context, constraints) {
                            final cols = Responsive.gridColumns(
                              constraints.maxWidth,
                              minColumnWidth: 320,
                              minCols: 1,
                              maxCols: 3,
                            );
                            Widget buildSkeleton(int index) => FadeIn(
                              index: index,
                              child: Container(
                                padding: const EdgeInsets.symmetric(
                                  horizontal: 12,
                                  vertical: 10,
                                ),
                                decoration: BoxDecoration(
                                  color: AppTheme.surface,
                                  borderRadius: BorderRadius.circular(
                                    AppTheme.radiusLg,
                                  ),
                                  border: Border.all(color: AppTheme.border),
                                ),
                                child: Row(
                                  children: [
                                    const SkeletonBox(
                                      width: 56,
                                      height: 56,
                                      radius: AppTheme.radiusSm,
                                    ),
                                    const SizedBox(width: 12),
                                    const Expanded(
                                      child: Column(
                                        crossAxisAlignment:
                                            CrossAxisAlignment.start,
                                        mainAxisAlignment:
                                            MainAxisAlignment.center,
                                        children: [
                                          Align(
                                            alignment: Alignment.centerLeft,
                                            child: FractionallySizedBox(
                                              widthFactor: 0.6,
                                              child: SkeletonBox(height: 14),
                                            ),
                                          ),
                                          SizedBox(height: 6),
                                          Align(
                                            alignment: Alignment.centerLeft,
                                            child: FractionallySizedBox(
                                              widthFactor: 0.35,
                                              child: SkeletonBox(height: 12),
                                            ),
                                          ),
                                        ],
                                      ),
                                    ),
                                    if (isSolo) ...[
                                      const SizedBox(width: 8),
                                      const SkeletonBox(
                                        width: 84,
                                        height: 48,
                                        radius: AppTheme.radiusMd,
                                      ),
                                    ],
                                  ],
                                ),
                              ),
                            );
                            if (cols == 1) {
                              return ListView.separated(
                                physics: const NeverScrollableScrollPhysics(),
                                padding: const EdgeInsets.fromLTRB(
                                  16,
                                  0,
                                  16,
                                  16,
                                ),
                                itemCount: 6,
                                separatorBuilder: (_, _) =>
                                    const SizedBox(height: 10),
                                itemBuilder: (_, index) => buildSkeleton(index),
                              );
                            }
                            final gridExtent = MediaQuery.textScalerOf(context)
                                .scale(88)
                                .clamp(88, 160)
                                .toDouble();
                            return GridView.builder(
                              physics: const NeverScrollableScrollPhysics(),
                              padding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
                              gridDelegate:
                                  SliverGridDelegateWithFixedCrossAxisCount(
                                    crossAxisCount: cols,
                                    mainAxisExtent: gridExtent,
                                    crossAxisSpacing: 12,
                                    mainAxisSpacing: 12,
                                  ),
                              itemCount: cols * 3,
                              itemBuilder: (_, index) => buildSkeleton(index),
                            );
                          },
                        )
                      : products.isEmpty
                      ? (isSolo
                            ? EmptyState(
                                message: l10n.inventoryEmpty,
                                icon: Icons.inventory_2_outlined,
                              )
                            : ListView(
                                physics: const AlwaysScrollableScrollPhysics(),
                                children: [
                                  const SizedBox(height: 80),
                                  EmptyState(
                                    message: l10n.inventoryEmpty,
                                    icon: Icons.inventory_2_outlined,
                                  ),
                                ],
                              ))
                      : LayoutBuilder(
                          builder: (context, constraints) {
                            final cols = Responsive.gridColumns(
                              constraints.maxWidth,
                              minColumnWidth: 320,
                              minCols: 1,
                              maxCols: 3,
                            );
                            Widget buildItem(int index) {
                              final product = products[index];
                              final low = product.currentStock <= 5;
                              return FadeIn(
                                index: index,
                                child: Semantics(
                                  button: isSolo,
                                  label: product.name,
                                  child: Material(
                                    color: low
                                        ? AppTheme.warnSoft
                                        : AppTheme.surface,
                                    shape: RoundedRectangleBorder(
                                      borderRadius: BorderRadius.circular(
                                        AppTheme.radiusLg,
                                      ),
                                      side: BorderSide(
                                        color: low
                                            ? AppTheme.warn
                                            : AppTheme.border,
                                      ),
                                    ),
                                    clipBehavior: Clip.antiAlias,
                                    child: InkWell(
                                      onTap: isSolo
                                          ? () => _openSoloProductModal(
                                              db,
                                              existing: product,
                                            )
                                          : null,
                                      child: Padding(
                                        padding: const EdgeInsets.symmetric(
                                          horizontal: 12,
                                          vertical: 10,
                                        ),
                                        child: Row(
                                          children: [
                                            ProductVisual(
                                              name: product.name,
                                              size: 56,
                                              lowStock: low,
                                              imageUrl: product.imageUrl,
                                            ),
                                            const SizedBox(width: 12),
                                            Expanded(
                                              child: Column(
                                                crossAxisAlignment:
                                                    CrossAxisAlignment.start,
                                                mainAxisAlignment:
                                                    MainAxisAlignment.center,
                                                children: [
                                                  Text(
                                                    product.name,
                                                    maxLines: 1,
                                                    overflow:
                                                        TextOverflow.ellipsis,
                                                    style: AppTheme.row,
                                                  ),
                                                  const SizedBox(height: 2),
                                                  Text(
                                                    low
                                                        ? l10n.inventoryOnlyLeft(
                                                            product
                                                                .currentStock,
                                                          )
                                                        : l10n.inventoryUnitReady(
                                                            product
                                                                .currentStock,
                                                          ),
                                                    maxLines: 1,
                                                    overflow:
                                                        TextOverflow.ellipsis,
                                                    style: AppTheme.meta
                                                        .copyWith(
                                                          color: low
                                                              ? AppTheme.warn
                                                              : AppTheme
                                                                    .inkMuted,
                                                        ),
                                                  ),
                                                ],
                                              ),
                                            ),
                                            if (isSolo)
                                              OutlinedButton(
                                                onPressed: () =>
                                                    _openSoloStockModal(
                                                      db,
                                                      product,
                                                    ),
                                                style: OutlinedButton.styleFrom(
                                                  minimumSize: const Size(
                                                    84,
                                                    48,
                                                  ),
                                                  side: BorderSide(
                                                    color: low
                                                        ? AppTheme.warn
                                                        : AppTheme.border,
                                                  ),
                                                  padding: EdgeInsets.zero,
                                                ),
                                                child: Text(
                                                  l10n.inventoryAdjust,
                                                  style: AppTheme.label
                                                      .copyWith(
                                                        color: low
                                                            ? AppTheme.warn
                                                            : AppTheme.ink,
                                                      ),
                                                ),
                                              ),
                                          ],
                                        ),
                                      ),
                                    ),
                                  ),
                                ),
                              );
                            }

                            if (cols == 1) {
                              return ListView.separated(
                                physics: isSolo
                                    ? null
                                    : const AlwaysScrollableScrollPhysics(),
                                padding: const EdgeInsets.fromLTRB(
                                  16,
                                  0,
                                  16,
                                  16,
                                ),
                                itemCount: products.length,
                                separatorBuilder: (_, _) =>
                                    const SizedBox(height: 10),
                                itemBuilder: (_, index) => buildItem(index),
                              );
                            }

                            final gridExtent = MediaQuery.textScalerOf(context)
                                .scale(88)
                                .clamp(88, 160)
                                .toDouble();
                            return GridView.builder(
                              physics: isSolo
                                  ? null
                                  : const AlwaysScrollableScrollPhysics(),
                              padding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
                              gridDelegate:
                                  SliverGridDelegateWithFixedCrossAxisCount(
                                    crossAxisCount: cols,
                                    mainAxisExtent: gridExtent,
                                    crossAxisSpacing: 12,
                                    mainAxisSpacing: 12,
                                  ),
                              itemCount: products.length,
                              itemBuilder: (_, index) => buildItem(index),
                            );
                          },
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
      },
    );
  }
}

class _SoloProductModal extends StatefulWidget {
  const _SoloProductModal({required this.db, this.existing});

  final AppDatabase db;
  final LocalProduct? existing;

  @override
  State<_SoloProductModal> createState() => _SoloProductModalState();
}

class _SoloProductModalState extends State<_SoloProductModal> {
  late final TextEditingController _nameCtrl = TextEditingController(
    text: widget.existing?.name ?? '',
  );
  late final TextEditingController _barcodeCtrl = TextEditingController(
    text: widget.existing?.barcode ?? '',
  );
  late final TextEditingController _categoryCtrl = TextEditingController(
    text: widget.existing?.categoryName ?? '',
  );
  late final TextEditingController _priceCtrl = TextEditingController(
    text: widget.existing != null ? '${widget.existing!.sellingPrice}' : '',
  );
  late final TextEditingController _stockCtrl = TextEditingController(
    text: widget.existing != null ? '${widget.existing!.currentStock}' : '0',
  );
  late String? _imagePath = widget.existing?.imageUrl;
  String? _errorMsg;
  bool _saving = false;

  @override
  void dispose() {
    _nameCtrl.dispose();
    _barcodeCtrl.dispose();
    _categoryCtrl.dispose();
    _priceCtrl.dispose();
    _stockCtrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final existing = widget.existing;
    final db = widget.db;

    return Padding(
      padding: EdgeInsets.fromLTRB(
        20,
        20,
        20,
        MediaQuery.of(context).viewInsets.bottom + 20,
      ),
      child: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(
              existing == null ? 'Tambah Produk Lokal' : 'Edit Produk',
              style: AppTheme.pageTitle,
            ),
            const SizedBox(height: 12),
            if (_errorMsg != null) ...[
              Text(
                _errorMsg!,
                style: AppTheme.body.copyWith(color: AppTheme.danger),
              ),
              const SizedBox(height: 8),
            ],
            TextField(
              controller: _nameCtrl,
              decoration: const InputDecoration(labelText: 'Nama Produk'),
            ),
            const SizedBox(height: 10),
            TextField(
              controller: _categoryCtrl,
              decoration: const InputDecoration(
                labelText: 'Kategori (Opsional)',
              ),
            ),
            const SizedBox(height: 10),
            TextField(
              controller: _barcodeCtrl,
              decoration: const InputDecoration(
                labelText: 'Barcode (Opsional)',
              ),
            ),
            const SizedBox(height: 10),
            Row(
              children: [
                Expanded(
                  child: TextField(
                    controller: _priceCtrl,
                    keyboardType: TextInputType.number,
                    decoration: const InputDecoration(
                      labelText: 'Harga Jual (Rp)',
                    ),
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: TextField(
                    controller: _stockCtrl,
                    keyboardType: TextInputType.number,
                    decoration: const InputDecoration(labelText: 'Stok'),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 12),
            Row(
              children: [
                ProductThumb(
                  size: 56,
                  imageUrl: _imagePath,
                  name: widget.existing?.name ?? '',
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: OutlinedButton.icon(
                    onPressed: () async {
                      final picked = await ImagePicker().pickImage(
                        source: ImageSource.gallery,
                        imageQuality: 80,
                      );
                      if (picked != null && mounted) {
                        setState(() => _imagePath = picked.path);
                      }
                    },
                    icon: const Icon(Icons.photo_library_outlined, size: 18),
                    label: Text(
                      _imagePath == null ? 'Pilih Foto Produk' : 'Ganti Foto',
                    ),
                  ),
                ),
                if (_imagePath != null)
                  IconButton(
                    onPressed: () => setState(() => _imagePath = null),
                    tooltip: context.l10n.a11yRemovePhoto,
                    icon: const Icon(Icons.close, color: AppTheme.danger),
                  ),
              ],
            ),
            const SizedBox(height: 16),
            ElevatedButton(
              onPressed: _saving
                  ? null
                  : () async {
                      final name = _nameCtrl.text.trim();
                      final rawPrice = _priceCtrl.text.trim();
                      final hasDigits = RegExp(r'\d').hasMatch(rawPrice);
                      final price = hasDigits
                          ? CurrencyFormatter.parse(rawPrice)
                          : null;
                      final stock = int.tryParse(_stockCtrl.text.trim()) ?? 0;
                      if (name.isEmpty || price == null || price < 0) {
                        setState(
                          () => _errorMsg =
                              'Nama produk dan harga valid wajib diisi.',
                        );
                        return;
                      }
                      setState(() => _saving = true);
                      try {
                        final catName = _categoryCtrl.text.trim();
                        if (catName.isNotEmpty) {
                          await db.upsertLocalCategory(
                            id: 'cat-${catName.toLowerCase().replaceAll(RegExp(r'[^a-z0-9]+'), '-')}',
                            name: catName,
                          );
                        }
                        await db.upsertLocalProduct(
                          id: existing?.id ?? const Uuid().v4(),
                          name: name,
                          barcode: _barcodeCtrl.text,
                          sellingPrice: price,
                          categoryName: catName,
                          currentStock: stock,
                          imageUrl: _imagePath,
                        );
                        if (context.mounted) Navigator.of(context).pop();
                      } finally {
                        if (mounted) setState(() => _saving = false);
                      }
                    },
              child: Text(
                existing == null ? 'Simpan Produk' : 'Simpan Perubahan',
              ),
            ),
            if (existing != null) ...[
              const SizedBox(height: 8),
              TextButton(
                onPressed: () async {
                  await db.deactivateLocalProduct(existing.id);
                  if (context.mounted) Navigator.of(context).pop();
                },
                child: Text(
                  'Hapus Produk',
                  style: AppTheme.label.copyWith(color: AppTheme.danger),
                ),
              ),
            ],
          ],
        ),
      ),
    );
  }
}

class _SoloStockDialog extends StatefulWidget {
  const _SoloStockDialog({required this.db, required this.product});

  final AppDatabase db;
  final LocalProduct product;

  @override
  State<_SoloStockDialog> createState() => _SoloStockDialogState();
}

class _SoloStockDialogState extends State<_SoloStockDialog> {
  final TextEditingController _deltaCtrl = TextEditingController(text: '1');
  bool _isAdd = true;

  @override
  void dispose() {
    _deltaCtrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      title: Text('Sesuaikan Stok · ${widget.product.name}'),
      content: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Text(
            'Stok saat ini: ${widget.product.currentStock}',
            style: AppTheme.meta,
          ),
          const SizedBox(height: 12),
          SegmentedButton<bool>(
            segments: const [
              ButtonSegment(value: true, label: Text('Tambah (+)')),
              ButtonSegment(value: false, label: Text('Kurang (-)')),
            ],
            selected: {_isAdd},
            onSelectionChanged: (s) => setState(() => _isAdd = s.first),
          ),
          const SizedBox(height: 12),
          TextField(
            controller: _deltaCtrl,
            keyboardType: TextInputType.number,
            decoration: const InputDecoration(labelText: 'Jumlah'),
          ),
        ],
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.of(context).pop(),
          child: const Text('Batal'),
        ),
        ElevatedButton(
          onPressed: () async {
            final qty = int.tryParse(_deltaCtrl.text.trim()) ?? 0;
            if (qty > 0) {
              await widget.db.adjustLocalStock(
                productId: widget.product.id,
                delta: _isAdd ? qty : -qty,
              );
            }
            if (context.mounted) Navigator.of(context).pop();
          },
          child: const Text('Simpan'),
        ),
      ],
    );
  }
}
