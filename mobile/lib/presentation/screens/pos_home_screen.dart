import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile_scanner/mobile_scanner.dart';
import '../../core/theme/app_theme.dart';
import '../../core/utils/currency_formatter.dart';
import '../../data/local/database.dart';
import '../providers/app_providers.dart';
import 'checkout_dialog.dart';
import 'owner_analytics_screen.dart';
import 'pin_lock_screen.dart';
import 'shift_modal.dart';
import 'sync_status_sheet.dart';

class PosHomeScreen extends ConsumerStatefulWidget {
  const PosHomeScreen({super.key});

  @override
  ConsumerState<PosHomeScreen> createState() => _PosHomeScreenState();
}

class _PosHomeScreenState extends ConsumerState<PosHomeScreen> {
  String _searchQuery = '';
  String? _selectedCategoryName;

  Future<void> _openBarcodeScanner(AppDatabase db) async {
    bool handled = false;
    await showDialog<void>(
      context: context,
      builder: (dialogContext) {
        return AlertDialog(
          title: const Text('Scan Barcode Produk'),
          content: SizedBox(
            width: 320,
            height: 280,
            child: ClipRRect(
              borderRadius: BorderRadius.circular(12),
              child: MobileScanner(
                onDetect: (capture) async {
                  if (handled) return;
                  final barcodes = capture.barcodes;
                  if (barcodes.isEmpty) return;
                  final code = barcodes.first.rawValue?.trim();
                  if (code == null || code.isEmpty) return;
                  handled = true;
                  Navigator.of(dialogContext).pop();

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
                },
              ),
            ),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.of(dialogContext).pop(),
              child: const Text('Tutup'),
            ),
          ],
        );
      },
    );
  }

  Future<void> _openStockAdjustmentDialog(AppDatabase db) async {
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

    LocalProduct selectedProduct = products.first;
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
                      value: selectedProduct.id,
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
                      decoration: const InputDecoration(
                        labelText: 'Stok Fisik Aktual',
                      ),
                    ),
                    const SizedBox(height: 12),
                    TextField(
                      controller: reasonCtrl,
                      decoration: const InputDecoration(
                        labelText: 'Alasan Penyesuaian',
                      ),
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
    final cashier = ref.watch(cashierProvider);
    final activeShift = ref.watch(activeShiftProvider);
    final cart = ref.watch(cartProvider);
    final totalAmount = ref.watch(cartProvider.notifier).totalAmount;
    final db = ref.watch(databaseProvider);

    return Scaffold(
      appBar: AppBar(
        title: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(cashier.storeName ?? 'Chryspar POS', style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 16)),
            Text(
              'Kasir: ${cashier.name ?? "Staf"} • Shift: ${activeShift != null ? "TERBUKA" : "BELUM BUKA"}',
              style: TextStyle(
                fontSize: 12,
                color: activeShift != null ? AppTheme.primaryEmerald : Colors.red,
                fontWeight: FontWeight.w600,
              ),
            ),
          ],
        ),
        actions: [
          // Shift button
          TextButton.icon(
            onPressed: () {
              showDialog(
                context: context,
                builder: (_) => ShiftModal(isOpening: activeShift == null),
              );
            },
            icon: Icon(
              activeShift == null ? Icons.lock_open : Icons.lock_outline,
              size: 18,
              color: activeShift == null ? AppTheme.primaryEmerald : AppTheme.accentAmber,
            ),
            label: Text(
              activeShift == null ? 'Buka Shift' : 'Tutup Shift',
              style: TextStyle(
                fontWeight: FontWeight.bold,
                color: activeShift == null ? AppTheme.primaryEmerald : AppTheme.accentAmber,
              ),
            ),
          ),

          // Sync indicator
          StreamBuilder<List<SyncOutboxData>>(
            stream: (db.select(db.syncOutbox)..where((tbl) => tbl.status.equals('PENDING'))).watch(),
            builder: (context, snapshot) {
              final count = snapshot.data?.length ?? 0;
              return IconButton(
                tooltip: 'Status Sinkronisasi',
                onPressed: () {
                  showModalBottomSheet(
                    context: context,
                    builder: (_) => const SyncStatusSheet(),
                  );
                },
                icon: Badge(
                  label: Text('$count'),
                  isLabelVisible: count > 0,
                  backgroundColor: AppTheme.accentAmber,
                  child: const Icon(Icons.sync),
                ),
              );
            },
          ),

          // Owner/Manager Stock Opname & Analytics Summary
          if (cashier.role?.toUpperCase() == 'OWNER' || cashier.role?.toUpperCase() == 'MANAGER') ...[
            IconButton(
              tooltip: 'Ringkasan Analitik',
              icon: const Icon(Icons.bar_chart_rounded),
              onPressed: () {
                Navigator.of(context).push(
                  MaterialPageRoute(builder: (_) => const OwnerAnalyticsScreen()),
                );
              },
            ),
            IconButton(
              tooltip: 'Penyesuaian Stok (Opname)',
              icon: const Icon(Icons.inventory_outlined),
              onPressed: () => _openStockAdjustmentDialog(db),
            ),
          ],

          // Lock screen
          IconButton(
            tooltip: 'Kunci Layar (PIN)',
            icon: const Icon(Icons.lock),
            onPressed: () {
              ref.read(cashierProvider.notifier).logout();
              Navigator.of(context).pushReplacement(
                MaterialPageRoute(builder: (_) => const PinLockScreen()),
              );
            },
          ),
        ],
      ),
      body: Row(
        children: [
          // Left Area: Catalog & Product Search
          Expanded(
            flex: 6,
            child: Column(
              children: [
                // Search Bar + Camera Barcode Scanner
                Padding(
                  padding: const EdgeInsets.all(12),
                  child: Row(
                    children: [
                      Expanded(
                        child: TextField(
                          decoration: InputDecoration(
                            hintText: 'Cari nama produk atau scan barcode...',
                            prefixIcon: const Icon(Icons.search),
                            suffixIcon: _searchQuery.isNotEmpty
                                ? IconButton(
                                    icon: const Icon(Icons.clear),
                                    onPressed: () => setState(() => _searchQuery = ''),
                                  )
                                : null,
                            filled: true,
                            fillColor: Colors.white,
                            border: OutlineInputBorder(
                              borderRadius: BorderRadius.circular(10),
                              borderSide: const BorderSide(color: AppTheme.slateBorder),
                            ),
                            contentPadding: const EdgeInsets.symmetric(horizontal: 16),
                          ),
                          onChanged: (val) => setState(() => _searchQuery = val.trim().toLowerCase()),
                        ),
                      ),
                      const SizedBox(width: 8),
                      IconButton.filled(
                        tooltip: 'Scan Barcode Kamera',
                        onPressed: () => _openBarcodeScanner(db),
                        style: IconButton.styleFrom(
                          backgroundColor: AppTheme.primaryEmerald,
                          foregroundColor: Colors.white,
                          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                        ),
                        icon: const Icon(Icons.qr_code_scanner),
                      ),
                    ],
                  ),
                ),

                // Offline Category Filter Chips (LocalCategories)
                StreamBuilder<List<LocalCategory>>(
                  stream: db.select(db.localCategories).watch(),
                  builder: (context, catSnapshot) {
                    final categories = catSnapshot.data ?? [];
                    if (categories.isEmpty) return const SizedBox.shrink();
                    return SizedBox(
                      height: 40,
                      child: ListView(
                        scrollDirection: Axis.horizontal,
                        padding: const EdgeInsets.symmetric(horizontal: 12),
                        children: [
                          Padding(
                            padding: const EdgeInsets.only(right: 8),
                            child: ChoiceChip(
                              label: const Text('Semua'),
                              selected: _selectedCategoryName == null,
                              onSelected: (_) => setState(() => _selectedCategoryName = null),
                            ),
                          ),
                          ...categories.map((cat) => Padding(
                                padding: const EdgeInsets.only(right: 8),
                                child: ChoiceChip(
                                  label: Text(cat.name),
                                  selected: _selectedCategoryName == cat.name,
                                  onSelected: (_) => setState(() {
                                    _selectedCategoryName = _selectedCategoryName == cat.name ? null : cat.name;
                                  }),
                                ),
                              )),
                        ],
                      ),
                    );
                  },
                ),

                // Products Stream Grid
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

                      if (products.isEmpty) {
                        return Center(
                          child: Column(
                            mainAxisAlignment: MainAxisAlignment.center,
                            children: const [
                              Icon(Icons.inventory_2_outlined, size: 48, color: AppTheme.slateMuted),
                              SizedBox(height: 8),
                              Text('Belum ada produk di database lokal.', style: TextStyle(color: AppTheme.slateMuted)),
                            ],
                          ),
                        );
                      }

                      return GridView.builder(
                        padding: const EdgeInsets.all(12),
                        gridDelegate: const SliverGridDelegateWithMaxCrossAxisExtent(
                          maxCrossAxisExtent: 180,
                          childAspectRatio: 0.85,
                          crossAxisSpacing: 10,
                          mainAxisSpacing: 10,
                        ),
                        itemCount: products.length,
                        itemBuilder: (context, index) {
                          final product = products[index];
                          return InkWell(
                            onTap: () {
                              ref.read(cartProvider.notifier).addProduct(product);
                            },
                            borderRadius: BorderRadius.circular(12),
                            child: Card(
                              child: Padding(
                                padding: const EdgeInsets.all(10),
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Container(
                                      height: 50,
                                      width: double.infinity,
                                      decoration: BoxDecoration(
                                        color: AppTheme.emeraldSurface,
                                        borderRadius: BorderRadius.circular(8),
                                      ),
                                      child: const Icon(Icons.shopping_bag_outlined, color: AppTheme.primaryEmerald),
                                    ),
                                    const SizedBox(height: 8),
                                    Text(
                                      product.name,
                                      maxLines: 2,
                                      overflow: TextOverflow.ellipsis,
                                      style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 13),
                                    ),
                                    const Spacer(),
                                    Text(
                                      CurrencyFormatter.formatBigInt(product.sellingPrice),
                                      style: const TextStyle(
                                        fontWeight: FontWeight.bold,
                                        color: AppTheme.primaryEmerald,
                                        fontSize: 13,
                                      ),
                                    ),
                                    Text(
                                      'Stok: ${product.currentStock}',
                                      style: const TextStyle(fontSize: 10, color: AppTheme.slateMuted),
                                    ),
                                  ],
                                ),
                              ),
                            ),
                          );
                        },
                      );
                    },
                  ),
                ),
              ],
            ),
          ),

          // Vertical divider
          const VerticalDivider(width: 1, color: AppTheme.slateBorder),

          // Right Area: Cart Sidebar
          Expanded(
            flex: 4,
            child: Container(
              color: Colors.white,
              child: Column(
                children: [
                  // Cart header
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
                    decoration: const BoxDecoration(
                      border: Border(bottom: BorderSide(color: AppTheme.slateBorder)),
                    ),
                    child: Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        const Text(
                          'Keranjang Belanja',
                          style: TextStyle(fontWeight: FontWeight.bold, fontSize: 16, color: AppTheme.slateDark),
                        ),
                        if (cart.isNotEmpty)
                          TextButton(
                            onPressed: () => ref.read(cartProvider.notifier).clear(),
                            child: const Text('Kosongkan', style: TextStyle(color: Colors.red, fontSize: 12)),
                          ),
                      ],
                    ),
                  ),

                  // Cart items list
                  Expanded(
                    child: cart.isEmpty
                        ? Center(
                            child: Column(
                              mainAxisAlignment: MainAxisAlignment.center,
                              children: const [
                                Icon(Icons.shopping_cart_outlined, size: 48, color: AppTheme.slateMuted),
                                SizedBox(height: 8),
                                Text('Keranjang masih kosong', style: TextStyle(color: AppTheme.slateMuted)),
                              ],
                            ),
                          )
                        : ListView.separated(
                            padding: const EdgeInsets.all(12),
                            itemCount: cart.length,
                            separatorBuilder: (_, _) => const Divider(height: 12),
                            itemBuilder: (context, index) {
                              final item = cart.values.elementAt(index);
                              return Row(
                                children: [
                                  Expanded(
                                    child: Column(
                                      crossAxisAlignment: CrossAxisAlignment.start,
                                      children: [
                                        Text(item.product.name, style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 13)),
                                        Text(
                                          CurrencyFormatter.formatBigInt(item.product.sellingPrice),
                                          style: const TextStyle(fontSize: 12, color: AppTheme.slateMuted),
                                        ),
                                      ],
                                    ),
                                  ),
                                  Row(
                                    children: [
                                      IconButton(
                                        icon: const Icon(Icons.remove_circle_outline, size: 20),
                                        onPressed: () {
                                          ref.read(cartProvider.notifier).updateQuantity(item.product.id, item.quantity - 1);
                                        },
                                      ),
                                      Text('${item.quantity}', style: const TextStyle(fontWeight: FontWeight.bold)),
                                      IconButton(
                                        icon: const Icon(Icons.add_circle_outline, size: 20),
                                        onPressed: () {
                                          ref.read(cartProvider.notifier).updateQuantity(item.product.id, item.quantity + 1);
                                        },
                                      ),
                                    ],
                                  ),
                                  Text(
                                    CurrencyFormatter.formatBigInt(item.subtotal),
                                    style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 13),
                                  ),
                                ],
                              );
                            },
                          ),
                  ),

                  // Cart total & checkout button
                  Container(
                    padding: const EdgeInsets.all(16),
                    decoration: const BoxDecoration(
                      color: Colors.white,
                      border: Border(top: BorderSide(color: AppTheme.slateBorder)),
                    ),
                    child: Column(
                      children: [
                        Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            const Text('Total Pembayaran:', style: TextStyle(fontSize: 14, color: AppTheme.slateMuted)),
                            Text(
                              CurrencyFormatter.formatBigInt(totalAmount),
                              style: const TextStyle(fontSize: 20, fontWeight: FontWeight.bold, color: AppTheme.primaryEmerald),
                            ),
                          ],
                        ),
                        const SizedBox(height: 12),
                        SizedBox(
                          width: double.infinity,
                          child: ElevatedButton(
                            onPressed: cart.isEmpty
                                ? null
                                : () {
                                    showDialog(
                                      context: context,
                                      builder: (_) => const CheckoutDialog(),
                                    );
                                  },
                            child: const Text('Bayar Sekarang'),
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}
