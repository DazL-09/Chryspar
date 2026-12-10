import 'dart:io';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:image_picker/image_picker.dart';
import 'package:uuid/uuid.dart';
import '../../core/theme/app_theme.dart';
import '../../core/utils/currency_formatter.dart';
import '../../core/utils/responsive.dart';
import '../../data/local/database.dart';
import '../providers/app_providers.dart';
import '../widgets/app_ui.dart';

class InventoryScreen extends ConsumerStatefulWidget {
  const InventoryScreen({super.key});

  @override
  ConsumerState<InventoryScreen> createState() => _InventoryScreenState();
}

class _InventoryScreenState extends ConsumerState<InventoryScreen> {
  int _filterIndex = 0;
  String _query = '';

  Future<void> _openSoloProductModal(AppDatabase db, {LocalProduct? existing}) async {
    await showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: AppTheme.surface,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(AppTheme.radiusSheet)),
      ),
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

  @override
  Widget build(BuildContext context) {
    final db = ref.watch(databaseProvider);
    final identity = ref.watch(terminalIdentityProvider);
    final outletLabel = identity.outletLabel;
    final isSolo = identity.isSolo;

    return StreamBuilder<List<LocalProduct>>(
      stream: (db.select(db.localProducts)..where((tbl) => tbl.isActive.equals(true))).watch(),
      builder: (context, snapshot) {
        final all = snapshot.data ?? [];
        final lowStock = all.where((p) => p.currentStock <= 5).toList();
        final categories = all
            .map((p) => p.categoryName)
            .whereType<String>()
            .where((name) => name.isNotEmpty)
            .toSet()
            .toList()
          ..sort();
        final filterIndex = _filterIndex.clamp(0, categories.length + 1);
        var products = switch (filterIndex) {
          1 => lowStock,
          > 1 => all.where((p) => p.categoryName == categories[filterIndex - 2]).toList(),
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
              title: 'Inventory',
              trailing: isSolo
                  ? GestureDetector(
                      onTap: () => _openSoloProductModal(db),
                      child: Container(
                        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
                        decoration: BoxDecoration(
                          color: AppTheme.inkBorder,
                          borderRadius: BorderRadius.circular(999),
                        ),
                        child: Row(
                          children: [
                            const Icon(Icons.add, size: 16, color: Colors.white),
                            const SizedBox(width: 6),
                            Text('Produk', style: AppTheme.label.copyWith(color: Colors.white)),
                          ],
                        ),
                      ),
                    )
                  : null,
              stats: [
                DarkStat(label: 'Active SKUs', value: '${all.length}'),
                DarkStat(
                  label: 'Low Stock',
                  value: '${lowStock.length} Items',
                  valueColor: AppTheme.warn,
                ),
              ],
            ),
            Padding(
              padding: const EdgeInsets.all(16),
              child: TextField(
                onChanged: (val) => setState(() => _query = val.trim().toLowerCase()),
                decoration: InputDecoration(
                  hintText: 'Search SKU or ingredient...',
                  prefixIcon: const Icon(Icons.search, size: 20, color: AppTheme.inkMuted),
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
              labels: ['All', 'Low Stock', ...categories],
              selectedIndex: filterIndex,
              onSelected: (index) => setState(() => _filterIndex = index),
            ),
            const SizedBox(height: 12),
            Expanded(
              child: Builder(
                builder: (context) {
                  final listContent = products.isEmpty
                      ? (isSolo
                          ? const EmptyState(message: 'Belum ada produk.', icon: Icons.inventory_2_outlined)
                          : ListView(
                              physics: const AlwaysScrollableScrollPhysics(),
                              children: const [
                                SizedBox(height: 80),
                                EmptyState(message: 'Belum ada produk.', icon: Icons.inventory_2_outlined),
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
                              return GestureDetector(
                                onTap: isSolo ? () => _openSoloProductModal(db, existing: product) : null,
                                child: Container(
                                  padding: const EdgeInsets.all(12),
                                  decoration: AppTheme.card(
                                    color: low ? AppTheme.warnSoft : AppTheme.surface,
                                    borderColor: low ? AppTheme.warn : AppTheme.border,
                                  ),
                                  child: Row(
                                    children: [
                                      ProductThumb(
                                        size: 56,
                                        lowStock: low,
                                        imageUrl: product.imageUrl,
                                      ),
                                      const SizedBox(width: 12),
                                      Expanded(
                                        child: Column(
                                          crossAxisAlignment: CrossAxisAlignment.start,
                                          mainAxisAlignment: MainAxisAlignment.center,
                                          children: [
                                            Text(product.name, maxLines: 1, overflow: TextOverflow.ellipsis, style: AppTheme.row),
                                            const SizedBox(height: 2),
                                            Text(
                                              low ? 'Only ${product.currentStock} Left · Reorder' : '${product.currentStock} Unit · Ready',
                                              style: AppTheme.meta.copyWith(color: low ? AppTheme.warn : AppTheme.inkMuted),
                                            ),
                                          ],
                                        ),
                                      ),
                                      if (isSolo)
                                        OutlinedButton(
                                          onPressed: () => _openSoloStockModal(db, product),
                                          style: OutlinedButton.styleFrom(
                                            minimumSize: const Size(84, 44),
                                            side: BorderSide(color: low ? AppTheme.warn : AppTheme.border),
                                            padding: EdgeInsets.zero,
                                          ),
                                          child: Text(
                                            'Adjust',
                                            style: AppTheme.label.copyWith(color: low ? AppTheme.warn : AppTheme.ink),
                                          ),
                                        ),
                                    ],
                                  ),
                                ),
                              );
                            }

                            if (cols == 1) {
                              return ListView.separated(
                                physics: isSolo ? null : const AlwaysScrollableScrollPhysics(),
                                padding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
                                itemCount: products.length,
                                separatorBuilder: (_, _) => const SizedBox(height: 10),
                                itemBuilder: (_, index) => buildItem(index),
                              );
                            }

                            return GridView.builder(
                              physics: isSolo ? null : const AlwaysScrollableScrollPhysics(),
                              padding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
                              gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(
                                crossAxisCount: cols,
                                mainAxisExtent: 88,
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
  late final TextEditingController _nameCtrl = TextEditingController(text: widget.existing?.name ?? '');
  late final TextEditingController _barcodeCtrl = TextEditingController(text: widget.existing?.barcode ?? '');
  late final TextEditingController _categoryCtrl = TextEditingController(text: widget.existing?.categoryName ?? '');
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
              decoration: const InputDecoration(labelText: 'Kategori (Opsional)'),
            ),
            const SizedBox(height: 10),
            TextField(
              controller: _barcodeCtrl,
              decoration: const InputDecoration(labelText: 'Barcode (Opsional)'),
            ),
            const SizedBox(height: 10),
            Row(
              children: [
                Expanded(
                  child: TextField(
                    controller: _priceCtrl,
                    keyboardType: TextInputType.number,
                    decoration: const InputDecoration(labelText: 'Harga Jual (Rp)'),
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
                ProductThumb(size: 56, imageUrl: _imagePath),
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
                    label: Text(_imagePath == null ? 'Pilih Foto Produk' : 'Ganti Foto'),
                  ),
                ),
                if (_imagePath != null)
                  IconButton(
                    onPressed: () => setState(() => _imagePath = null),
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
                      final price = hasDigits ? CurrencyFormatter.parse(rawPrice) : null;
                      final stock = int.tryParse(_stockCtrl.text.trim()) ?? 0;
                      if (name.isEmpty || price == null || price < 0) {
                        setState(() => _errorMsg = 'Nama produk dan harga valid wajib diisi.');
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
              child: Text(existing == null ? 'Simpan Produk' : 'Simpan Perubahan'),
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
          Text('Stok saat ini: ${widget.product.currentStock}', style: AppTheme.meta),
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
