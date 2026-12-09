import 'dart:io';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:image_picker/image_picker.dart';
import 'package:uuid/uuid.dart';
import '../../core/theme/app_theme.dart';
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
    final nameCtrl = TextEditingController(text: existing?.name ?? '');
    final barcodeCtrl = TextEditingController(text: existing?.barcode ?? '');
    final categoryCtrl = TextEditingController(text: existing?.categoryName ?? '');
    final priceCtrl = TextEditingController(
      text: existing != null ? '${existing.sellingPrice}' : '',
    );
    final stockCtrl = TextEditingController(
      text: existing != null ? '${existing.currentStock}' : '0',
    );
    String? imagePath = existing?.imageUrl;
    String? errorMsg;

    await showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: AppTheme.surface,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(AppTheme.radiusSheet)),
      ),
      builder: (sheetCtx) => StatefulBuilder(
        builder: (sheetCtx, setSheetState) {
          return Padding(
            padding: EdgeInsets.fromLTRB(
              20,
              20,
              20,
              MediaQuery.of(sheetCtx).viewInsets.bottom + 20,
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
                  if (errorMsg != null) ...[
                    Text(
                      errorMsg!,
                      style: AppTheme.body.copyWith(color: AppTheme.danger),
                    ),
                    const SizedBox(height: 8),
                  ],
                  TextField(
                    controller: nameCtrl,
                    decoration: const InputDecoration(labelText: 'Nama Produk'),
                  ),
                  const SizedBox(height: 10),
                  TextField(
                    controller: categoryCtrl,
                    decoration: const InputDecoration(labelText: 'Kategori (Opsional)'),
                  ),
                  const SizedBox(height: 10),
                  TextField(
                    controller: barcodeCtrl,
                    decoration: const InputDecoration(labelText: 'Barcode (Opsional)'),
                  ),
                  const SizedBox(height: 10),
                  Row(
                    children: [
                      Expanded(
                        child: TextField(
                          controller: priceCtrl,
                          keyboardType: TextInputType.number,
                          decoration: const InputDecoration(labelText: 'Harga Jual (Rp)'),
                        ),
                      ),
                      const SizedBox(width: 12),
                      Expanded(
                        child: TextField(
                          controller: stockCtrl,
                          keyboardType: TextInputType.number,
                          decoration: const InputDecoration(labelText: 'Stok'),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 12),
                  Row(
                    children: [
                      ProductThumb(size: 56, imageUrl: imagePath),
                      const SizedBox(width: 12),
                      Expanded(
                        child: OutlinedButton.icon(
                          onPressed: () async {
                            final picked = await ImagePicker().pickImage(
                              source: ImageSource.gallery,
                              imageQuality: 80,
                            );
                            if (picked != null) {
                              setSheetState(() => imagePath = picked.path);
                            }
                          },
                          icon: const Icon(Icons.photo_library_outlined, size: 18),
                          label: Text(imagePath == null ? 'Pilih Foto Produk' : 'Ganti Foto'),
                        ),
                      ),
                      if (imagePath != null)
                        IconButton(
                          onPressed: () => setSheetState(() => imagePath = null),
                          icon: const Icon(Icons.close, color: AppTheme.danger),
                        ),
                    ],
                  ),
                  const SizedBox(height: 16),
                  ElevatedButton(
                    onPressed: () async {
                      final name = nameCtrl.text.trim();
                      final price = int.tryParse(priceCtrl.text.trim());
                      final stock = int.tryParse(stockCtrl.text.trim()) ?? 0;
                      if (name.isEmpty || price == null || price < 0) {
                        setSheetState(() => errorMsg = 'Nama produk dan harga valid wajib diisi.');
                        return;
                      }
                      final catName = categoryCtrl.text.trim();
                      if (catName.isNotEmpty) {
                        await db.upsertLocalCategory(
                          id: 'cat-${catName.toLowerCase().replaceAll(RegExp(r'[^a-z0-9]+'), '-')}',
                          name: catName,
                        );
                      }
                      await db.upsertLocalProduct(
                        id: existing?.id ?? const Uuid().v4(),
                        name: name,
                        barcode: barcodeCtrl.text,
                        sellingPrice: price,
                        categoryName: catName,
                        currentStock: stock,
                        imageUrl: imagePath,
                      );
                      if (sheetCtx.mounted) Navigator.of(sheetCtx).pop();
                    },
                    child: Text(existing == null ? 'Simpan Produk' : 'Simpan Perubahan'),
                  ),
                  if (existing != null) ...[
                    const SizedBox(height: 8),
                    TextButton(
                      onPressed: () async {
                        await db.deactivateLocalProduct(existing.id);
                        if (sheetCtx.mounted) Navigator.of(sheetCtx).pop();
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
        },
      ),
    );
  }

  Future<void> _openSoloStockModal(AppDatabase db, LocalProduct product) async {
    final deltaCtrl = TextEditingController(text: '1');
    bool isAdd = true;

    await showDialog(
      context: context,
      builder: (dialogCtx) => StatefulBuilder(
        builder: (dialogCtx, setDialogState) => AlertDialog(
          title: Text('Sesuaikan Stok · ${product.name}'),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Text('Stok saat ini: ${product.currentStock}', style: AppTheme.meta),
              const SizedBox(height: 12),
              SegmentedButton<bool>(
                segments: const [
                  ButtonSegment(value: true, label: Text('Tambah (+)')),
                  ButtonSegment(value: false, label: Text('Kurang (-)')),
                ],
                selected: {isAdd},
                onSelectionChanged: (s) => setDialogState(() => isAdd = s.first),
              ),
              const SizedBox(height: 12),
              TextField(
                controller: deltaCtrl,
                keyboardType: TextInputType.number,
                decoration: const InputDecoration(labelText: 'Jumlah'),
              ),
            ],
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.of(dialogCtx).pop(),
              child: const Text('Batal'),
            ),
            ElevatedButton(
              onPressed: () async {
                final qty = int.tryParse(deltaCtrl.text.trim()) ?? 0;
                if (qty > 0) {
                  await db.adjustLocalStock(
                    productId: product.id,
                    delta: isAdd ? qty : -qty,
                  );
                }
                if (dialogCtx.mounted) Navigator.of(dialogCtx).pop();
              },
              child: const Text('Simpan'),
            ),
          ],
        ),
      ),
    );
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
              child: products.isEmpty
                  ? const EmptyState(message: 'Belum ada produk.', icon: Icons.inventory_2_outlined)
                  : ListView.separated(
                      padding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
                      itemCount: products.length,
                      separatorBuilder: (_, _) => const SizedBox(height: 10),
                      itemBuilder: (context, index) {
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
                      },
                    ),
            ),
          ],
        );
      },
    );
  }
}
