import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/theme/app_theme.dart';
import '../../data/local/database.dart';
import '../providers/app_providers.dart';
import '../widgets/app_ui.dart';

/// Stock list with low-stock highlighting and the existing opname adjustment.
class InventoryScreen extends ConsumerStatefulWidget {
  const InventoryScreen({super.key});

  @override
  ConsumerState<InventoryScreen> createState() => _InventoryScreenState();
}

class _InventoryScreenState extends ConsumerState<InventoryScreen> {
  int _filterIndex = 0;
  String _query = '';

  Future<void> _openStockAdjustment(AppDatabase db, {LocalProduct? preset}) async {
    final cashier = ref.read(cashierProvider);
    final syncRepo = ref.read(syncRepositoryProvider);
    if ((cashier.token ?? '').isNotEmpty && (cashier.storeId ?? '').isNotEmpty) {
      await syncRepo.refreshInventoryStockFromServer(
        token: cashier.token!,
        storeId: cashier.storeId!,
      );
    }
    final products = await (db.select(db.localProducts)..where((tbl) => tbl.isActive.equals(true))).get();
    if (!mounted) return;
    if (products.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Belum ada produk lokal untuk disesuaikan.')),
      );
      return;
    }

    var selectedProduct = preset ?? products.first;
    final actualQtyCtrl = TextEditingController(text: selectedProduct.currentStock.toString());
    final reasonCtrl = TextEditingController(text: 'Stock opname mobile');
    bool isSubmitting = false;

    await showDialog<void>(
      context: context,
      builder: (dialogContext) {
        return StatefulBuilder(
          builder: (context, setModalState) {
            return AlertDialog(
              title: const Text('Penyesuaian Stok (Opname)'),
              content: SingleChildScrollView(
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    DropdownButtonFormField<String>(
                      initialValue: selectedProduct.id,
                      isExpanded: true,
                      decoration: const InputDecoration(labelText: 'Produk'),
                      items: products
                          .map((p) => DropdownMenuItem<String>(
                                value: p.id,
                                child: Text('${p.name} (Stok: ${p.currentStock})'),
                              ))
                          .toList(),
                      onChanged: (val) {
                        if (val == null) return;
                        final found = products.firstWhere((p) => p.id == val);
                        setModalState(() {
                          selectedProduct = found;
                          actualQtyCtrl.text = found.currentStock.toString();
                        });
                      },
                    ),
                    const SizedBox(height: 12),
                    TextField(
                      controller: actualQtyCtrl,
                      keyboardType: TextInputType.number,
                      decoration: const InputDecoration(labelText: 'Stok Fisik Aktual'),
                    ),
                    const SizedBox(height: 12),
                    TextField(
                      controller: reasonCtrl,
                      decoration: const InputDecoration(labelText: 'Alasan Penyesuaian'),
                    ),
                  ],
                ),
              ),
              actions: [
                TextButton(
                  onPressed: isSubmitting ? null : () => Navigator.of(dialogContext).pop(),
                  child: const Text('Batal'),
                ),
                ElevatedButton(
                  onPressed: isSubmitting
                      ? null
                      : () async {
                          final token = cashier.token ?? '';
                          final storeId = cashier.storeId ?? '';
                          final actualQty = int.tryParse(actualQtyCtrl.text.trim());
                          final reason = reasonCtrl.text.trim();
                          if (token.isEmpty || storeId.isEmpty || actualQty == null || actualQty < 0 || reason.isEmpty) {
                            return;
                          }
                          setModalState(() => isSubmitting = true);
                          try {
                            await syncRepo.submitStockAdjustment(
                              token: token,
                              storeId: storeId,
                              productId: selectedProduct.id,
                              actualQuantity: actualQty,
                              reason: reason,
                            );
                            if (dialogContext.mounted) Navigator.of(dialogContext).pop();
                            if (mounted) {
                              ScaffoldMessenger.of(this.context).showSnackBar(
                                SnackBar(content: Text('Stok ${selectedProduct.name} disesuaikan ke $actualQty')),
                              );
                            }
                          } catch (e) {
                            setModalState(() => isSubmitting = false);
                            if (mounted) {
                              ScaffoldMessenger.of(this.context).showSnackBar(
                                SnackBar(content: Text('Gagal menyesuaikan stok: $e')),
                              );
                            }
                          }
                        },
                  child: Text(isSubmitting ? 'Menyimpan...' : 'Simpan'),
                ),
              ],
            );
          },
        );
      },
    );
  }

  @override
  Widget build(BuildContext context) {
    final db = ref.watch(databaseProvider);
    final outletLabel = ref.watch(terminalIdentityProvider).outletLabel;
    final cashierRole = (ref.watch(cashierProvider).role ?? 'CASHIER').toUpperCase();
    final isManager = cashierRole == 'OWNER' || cashierRole == 'MANAGER';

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
              trailing: isManager
                  ? GestureDetector(
                      onTap: () => _openStockAdjustment(db),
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
                            Text('Stock In', style: AppTheme.label.copyWith(color: Colors.white)),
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
                        return Container(
                          padding: const EdgeInsets.all(12),
                          decoration: AppTheme.card(
                            color: low ? AppTheme.warnSoft : AppTheme.surface,
                            borderColor: low ? AppTheme.warn : AppTheme.border,
                          ),
                          child: Row(
                            children: [
                              ProductThumb(size: 56, lowStock: low),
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
                              if (isManager)
                                OutlinedButton(
                                  onPressed: () => _openStockAdjustment(db, preset: product),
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
