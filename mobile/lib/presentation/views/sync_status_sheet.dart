import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/theme/app_theme.dart';
import '../providers/app_providers.dart';
import '../widgets/app_ui.dart';

class SyncStatusSheet extends ConsumerStatefulWidget {
  const SyncStatusSheet({super.key});

  @override
  ConsumerState<SyncStatusSheet> createState() => _SyncStatusSheetState();
}

class _SyncStatusSheetState extends ConsumerState<SyncStatusSheet> {
  bool _isSyncing = false;
  String? _statusMessage;

  Future<void> _triggerSync() async {
    final syncWorker = ref.read(syncWorkerProvider);
    final db = ref.read(databaseProvider);

    setState(() {
      _isSyncing = true;
      _statusMessage = 'Menghubungkan ke server...';
    });

    final pendingBefore = await db.getPendingOutbox();
    final result = await syncWorker.flushOutbox();

    if (mounted) {
      setState(() {
        _isSyncing = false;
        if (result.success) {
          if (result.rejected.isNotEmpty) {
            final firstReason = result.rejected.first['reason']?.toString() ?? 'Ditolak server';
            _statusMessage =
                'Sync selesai dengan ${result.rejected.length} ditolak (${result.accepted.length} diterima). Alasan: $firstReason';
          } else if (pendingBefore.isNotEmpty &&
              result.processed == 0 &&
              result.accepted.isEmpty &&
              result.duplicate.isEmpty) {
            _statusMessage =
                'Sync tidak memproses antrean (${pendingBefore.length} pending).';
          } else {
            _statusMessage =
                'Sinkronisasi berhasil! ${result.accepted.length} diterima, ${result.duplicate.length} duplikat.';
          }
        } else {
          final err = result.errorMessage ?? 'Gagal sinkronisasi';
          _statusMessage = err.contains('401')
              ? 'Autentikasi gagal (401). Masuk ulang sebagai owner dari menu Perangkat & Outlet.'
              : err;
        }
      });
    }
  }

  Future<void> _triggerProductSync() async {
    final catalogRepo = ref.read(catalogRepositoryProvider);
    final cashier = ref.read(cashierProvider);
    final pinSecurity = ref.read(pinSecurityProvider);
    final identity = ref.read(terminalIdentityProvider);
    final storeId = identity.storeId ?? '';

    setState(() {
      _isSyncing = true;
      _statusMessage = 'Mengambil katalog produk & stok dari server...';
    });

    try {
      final rawToken = (cashier.token != null && cashier.token!.isNotEmpty)
          ? cashier.token!
          : ((await pinSecurity.getDeviceToken()) ?? '');

      if (storeId.isEmpty) {
        if (mounted) {
          setState(() {
            _statusMessage = 'Store ID belum tersedia. Pasangkan perangkat terlebih dahulu.';
          });
        }
        return;
      }

      final syncedProducts = await catalogRepo.refreshCatalogFromServer(
        token: rawToken,
        storeId: storeId,
      );
      final syncedStocks = await catalogRepo.refreshInventoryStockFromServer(
        token: rawToken,
        storeId: storeId,
      );

      if (mounted) {
        setState(() {
          _statusMessage =
              'Sinkronisasi katalog berhasil! $syncedProducts produk, ${syncedStocks.length} stok diperbarui.';
        });
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          final err = e.toString();
          _statusMessage = err.contains('401')
              ? 'Autentikasi gagal (401). Masuk ulang sebagai owner dari menu Perangkat & Outlet.'
              : 'Gagal sinkronisasi katalog: $err';
        });
      }
    } finally {
      if (mounted) {
        setState(() {
          _isSyncing = false;
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final db = ref.watch(databaseProvider);

    return Padding(
      padding: const EdgeInsets.fromLTRB(24, 16, 24, 24),
      child: FutureBuilder(
        future: Future.wait([db.getPendingOutbox(), db.getRejectedOutbox()]),
        builder: (context, snapshot) {
          final pending = snapshot.data?[0] ?? const [];
          final rejected = snapshot.data?[1] ?? const [];

          return SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const AdaptiveSheetHeader(
                  icon: Icons.sync,
                  title: 'Status Sinkronisasi',
                  iconColor: AppTheme.success,
                  iconBgColor: AppTheme.successSoft,
                ),
              const Divider(),
              const SizedBox(height: 12),

              Container(
                padding: const EdgeInsets.all(16),
                decoration: BoxDecoration(
                  color: pending.isEmpty ? AppTheme.emeraldSurface : Colors.amber.shade50,
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(
                    color: pending.isEmpty ? AppTheme.emeraldLight.withValues(alpha: 0.3) : Colors.amber.shade200,
                  ),
                ),
                child: Row(
                  children: [
                    Icon(
                      pending.isEmpty ? Icons.cloud_done : Icons.cloud_upload_outlined,
                      color: pending.isEmpty ? AppTheme.primaryEmerald : AppTheme.accentAmber,
                      size: 28,
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            pending.isEmpty ? 'Semua data telah tersinkronisasi' : '${pending.length} transaksi dalam antrean lokal',
                            style: TextStyle(
                              fontWeight: FontWeight.bold,
                              color: pending.isEmpty ? AppTheme.primaryEmerald : AppTheme.slateDark,
                            ),
                          ),
                          const SizedBox(height: 2),
                          Text(
                            pending.isEmpty ? 'Offline database mutasi bersih' : 'Data aman di SQLite dan siap dikirim ke cloud saat online.',
                            style: const TextStyle(fontSize: 12, color: AppTheme.slateMuted),
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
              ),

              if (rejected.isNotEmpty) ...[
                const SizedBox(height: 12),
                Container(
                  padding: const EdgeInsets.all(14),
                  decoration: BoxDecoration(
                    color: Colors.red.shade50,
                    borderRadius: BorderRadius.circular(12),
                    border: Border.all(color: Colors.red.shade200),
                  ),
                  child: Row(
                    children: [
                      Icon(Icons.error_outline, color: Colors.red.shade700, size: 24),
                      const SizedBox(width: 12),
                      Expanded(
                        child: Text(
                          '${rejected.length} transaksi ditolak server (DLQ)',
                          style: TextStyle(
                            fontWeight: FontWeight.w600,
                            color: Colors.red.shade800,
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
              ],

              if (_statusMessage != null) ...[
                const SizedBox(height: 12),
                Text(
                  _statusMessage!,
                  style: TextStyle(
                    fontSize: 13,
                    color: _statusMessage!.contains('berhasil') ? AppTheme.primaryEmerald : Colors.red,
                    fontWeight: FontWeight.w600,
                  ),
                ),
              ],

              const SizedBox(height: 20),
              SizedBox(
                width: double.infinity,
                child: ElevatedButton.icon(
                  onPressed: _isSyncing ? null : _triggerSync,
                  icon: _isSyncing
                      ? const SizedBox(
                          width: 16,
                          height: 16,
                          child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white),
                        )
                      : const Icon(Icons.sync),
                  label: Text(_isSyncing ? 'Menyinkronkan...' : 'Sinkronkan Sekarang'),
                ),
              ),
              const SizedBox(height: 12),
              SizedBox(
                width: double.infinity,
                child: OutlinedButton.icon(
                  onPressed: _isSyncing ? null : _triggerProductSync,
                  icon: _isSyncing
                      ? const SizedBox(
                          width: 16,
                          height: 16,
                          child: CircularProgressIndicator(strokeWidth: 2),
                        )
                      : const Icon(Icons.inventory_2_outlined),
                  label: Text(_isSyncing ? 'Menyinkronkan...' : 'Sync Produk & Stok'),
                ),
              ),
              if (rejected.isNotEmpty) ...[
                const SizedBox(height: 12),
                SizedBox(
                  width: double.infinity,
                  child: OutlinedButton.icon(
                    onPressed: _isSyncing
                        ? null
                        : () async {
                            await db.requeueRejectedOutbox();
                            await _triggerSync();
                          },
                    icon: const Icon(Icons.replay),
                    label: Text('Retry Rejected (${rejected.length})'),
                  ),
                ),
              ],
            ],
          ),
        );
      },
      ),
    );
  }
}
