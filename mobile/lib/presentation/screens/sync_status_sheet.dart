import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/constants/api_constants.dart';
import '../../core/theme/app_theme.dart';
import '../providers/app_providers.dart';

class SyncStatusSheet extends ConsumerStatefulWidget {
  const SyncStatusSheet({super.key});

  @override
  ConsumerState<SyncStatusSheet> createState() => _SyncStatusSheetState();
}

class _SyncStatusSheetState extends ConsumerState<SyncStatusSheet> {
  bool _isSyncing = false;
  String? _statusMessage;
  final List<String> _logs = [];

  void _addLog(String line) {
    debugPrint('[SyncStatusSheet] $line');
    _logs.add(line);
  }

  Future<void> _triggerSync() async {
    final syncWorker = ref.read(syncWorkerProvider);
    final syncRepo = ref.read(syncRepositoryProvider);
    final db = ref.read(databaseProvider);
    final cashier = ref.read(cashierProvider);
    final pinSecurity = ref.read(pinSecurityProvider);

    setState(() {
      _isSyncing = true;
      _statusMessage = 'Menghubungkan ke server...';
      _logs.clear();
    });

    final pendingBefore = await db.getPendingOutbox();
    final rawToken = (cashier.token != null && cashier.token!.isNotEmpty)
        ? cashier.token!
        : ((await pinSecurity.getDeviceToken()) ?? '');
    final tokenKind = rawToken.isEmpty
        ? 'EMPTY'
        : rawToken.startsWith('chrdev_')
            ? 'device (${rawToken.substring(0, rawToken.length < 12 ? rawToken.length : 12)}...)'
            : 'jwt (len=${rawToken.length})';

    _addLog('POST ${syncRepo.baseUrl}${ApiConstants.syncBatch}');
    _addLog('Token: $tokenKind');
    _addLog('Pending before: ${pendingBefore.length}');
    for (final item in pendingBefore) {
      _addLog(' -> ${item.recordType} id=${item.recordId} status=${item.status} retry=${item.retryCount}');
    }

    final result = await syncWorker.flushOutbox();
    final pendingAfter = await db.getPendingOutbox();

    _addLog(
      'Response: success=${result.success} processed=${result.processed} '
      'accepted=${result.accepted.length} duplicate=${result.duplicate.length} rejected=${result.rejected.length}',
    );
    for (final r in result.rejected) {
      _addLog('REJECTED [${r['id']}]: ${r['reason']}');
    }
    if (result.errorMessage != null && result.errorMessage!.isNotEmpty) {
      _addLog('ERROR: ${result.errorMessage}');
    }
    _addLog('Pending after: ${pendingAfter.length}');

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
                'Sync tidak memproses antrean (${pendingBefore.length} pending). Cek log di bawah.';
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
    final syncRepo = ref.read(syncRepositoryProvider);
    final cashier = ref.read(cashierProvider);
    final pinSecurity = ref.read(pinSecurityProvider);
    final identity = ref.read(terminalIdentityProvider);
    final storeId = identity.storeId ?? '';

    setState(() {
      _isSyncing = true;
      _statusMessage = 'Mengambil katalog produk & stok dari server...';
      _logs.clear();
    });

    try {
      final rawToken = (cashier.token != null && cashier.token!.isNotEmpty)
          ? cashier.token!
          : ((await pinSecurity.getDeviceToken()) ?? '');
      final tokenKind = rawToken.isEmpty
          ? 'EMPTY'
          : rawToken.startsWith('chrdev_')
              ? 'device (${rawToken.substring(0, rawToken.length < 12 ? rawToken.length : 12)}...)'
              : 'jwt (len=${rawToken.length})';

      _addLog('GET ${syncRepo.baseUrl}${ApiConstants.categories}');
      _addLog('GET ${syncRepo.baseUrl}${ApiConstants.products}?store_id=$storeId');
      _addLog('GET ${syncRepo.baseUrl}${ApiConstants.inventoryStock}?store_id=$storeId');
      _addLog('Token: $tokenKind');

      if (storeId.isEmpty) {
        _addLog('ERROR: Store ID kosong');
        if (mounted) {
          setState(() {
            _statusMessage = 'Store ID belum tersedia. Pasangkan perangkat terlebih dahulu.';
          });
        }
        return;
      }

      final syncedProducts = await syncRepo.refreshCatalogFromServer(
        token: rawToken,
        storeId: storeId,
      );
      final syncedStocks = await syncRepo.refreshInventoryStockFromServer(
        token: rawToken,
        storeId: storeId,
      );

      _addLog('Response: products=$syncedProducts stock_items=${syncedStocks.length}');

      if (mounted) {
        setState(() {
          _statusMessage =
              'Sinkronisasi katalog berhasil! $syncedProducts produk, ${syncedStocks.length} stok diperbarui.';
        });
      }
    } catch (e) {
      _addLog('ERROR: $e');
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

    return Container(
      padding: const EdgeInsets.all(24),
      decoration: const BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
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
                Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Row(
                    children: const [
                      Icon(Icons.sync, color: AppTheme.primaryEmerald),
                      SizedBox(width: 8),
                      Text(
                        'Status Sinkronisasi Batch (ADR-006)',
                        style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold, color: AppTheme.slateDark),
                      ),
                    ],
                  ),
                  IconButton(
                    icon: const Icon(Icons.close),
                    onPressed: () => Navigator.of(context).pop(),
                  ),
                ],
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

              if (_logs.isNotEmpty) ...[
                const SizedBox(height: 12),
                Container(
                  width: double.infinity,
                  constraints: const BoxConstraints(maxHeight: 180),
                  padding: const EdgeInsets.all(10),
                  decoration: BoxDecoration(
                    color: AppTheme.slateDark,
                    borderRadius: BorderRadius.circular(10),
                  ),
                  child: SingleChildScrollView(
                    child: SelectableText(
                      _logs.join('\n'),
                      style: const TextStyle(
                        fontFamily: 'monospace',
                        fontSize: 11,
                        color: Colors.white,
                        height: 1.35,
                      ),
                    ),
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
