import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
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

  Future<void> _triggerSync() async {
    final syncWorker = ref.read(syncWorkerProvider);

    setState(() {
      _isSyncing = true;
      _statusMessage = 'Menghubungkan ke server...';
    });

    final result = await syncWorker.flushOutbox();

    if (mounted) {
      setState(() {
        _isSyncing = false;
        if (result.success) {
          if (result.rejected.isNotEmpty) {
            final firstReason = result.rejected.first['reason']?.toString() ?? 'Ditolak server';
            _statusMessage =
                'Sync selesai dengan ${result.rejected.length} ditolak (${result.accepted.length} diterima). Alasan: $firstReason';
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
        future: db.getPendingOutbox(),
        builder: (context, snapshot) {
          final pending = snapshot.data ?? [];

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
            ],
          ),
        );
      },
      ),
    );
  }
}
