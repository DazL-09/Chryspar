import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';
import '../../core/theme/app_theme.dart';
import '../../data/local/database.dart';
import '../providers/app_providers.dart';
import '../widgets/app_ui.dart';
import '../widgets/auth_ui.dart';
import 'pair_device_screen.dart';
import 'setup_mode_screen.dart';
import 'sign_in_screen.dart';

/// Account & terminal status screen matching Figma node 472:933.
class AccountScreen extends ConsumerWidget {
  const AccountScreen({super.key});

  Future<void> _resetToSetupMode(
    BuildContext context,
    WidgetRef ref,
    AppDatabase db,
  ) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (dialogCtx) => AlertDialog(
        title: const Text('Ganti Mode Setup?'),
        content: const Text(
          'Semua data lokal di perangkat ini akan dihapus dan Anda kembali ke pemilihan mode Solo / Tim.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(dialogCtx).pop(false),
            child: const Text('Batal'),
          ),
          ElevatedButton(
            onPressed: () => Navigator.of(dialogCtx).pop(true),
            child: const Text('Lanjutkan'),
          ),
        ],
      ),
    );
    if (confirmed != true) return;

    await ref.read(pinSecurityProvider).clearTerminalData();
    await db.clearLocalSessionData();
    ref.read(cashierProvider.notifier).logout();
    await ref.read(terminalIdentityProvider.notifier).refresh();
    if (!context.mounted) return;
    Navigator.of(context).pushAndRemoveUntil(
      smoothRoute(const SetupModeScreen()),
      (route) => false,
    );
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final cashier = ref.watch(cashierProvider);
    final identity = ref.watch(terminalIdentityProvider);
    final db = ref.watch(databaseProvider);
    final security = ref.watch(pinSecurityProvider);

    return Scaffold(
      backgroundColor: AppTheme.ink,
      body: SafeArea(
        bottom: false,
        child: StreamBuilder<List<SyncOutboxData>>(
          stream: (db.select(db.syncOutbox)
                ..where((tbl) => tbl.status.equals('PENDING')))
              .watch(),
          builder: (context, outboxSnapshot) {
            final queued = outboxSnapshot.data?.length ?? 0;
            return StreamBuilder<List<LocalOrder>>(
              stream: db.watchOrders(),
              builder: (context, orderSnapshot) {
                final orders = orderSnapshot.data ?? [];
                final synced = orders.where((o) => o.isSynced).toList();
                final lastSync = synced.isEmpty
                    ? '-'
                    : DateFormat('dd MMM HH:mm').format(synced.first.createdAt);

                return SingleChildScrollView(
                  child: Stack(
                    children: [
                      Column(
                        children: [
                          Container(
                            height: 160,
                            color: AppTheme.ink,
                            padding: const EdgeInsets.fromLTRB(8, 8, 8, 0),
                            alignment: Alignment.topCenter,
                            child: Row(
                              children: [
                                IconButton(
                                  onPressed: () => Navigator.of(context).pop(),
                                  icon: const Icon(
                                    Icons.arrow_back,
                                    color: Colors.white,
                                  ),
                                  tooltip: 'Kembali',
                                ),
                                Expanded(
                                  child: Text(
                                    'Account',
                                    textAlign: TextAlign.center,
                                    style: AppTheme.pageTitle.copyWith(
                                      color: Colors.white,
                                      fontSize: 16,
                                    ),
                                  ),
                                ),
                                const SizedBox(width: 48),
                              ],
                            ),
                          ),
                          Container(
                            width: double.infinity,
                            padding: const EdgeInsets.fromLTRB(16, 96, 16, 24),
                            decoration: const BoxDecoration(
                              color: AppTheme.canvas,
                              borderRadius: BorderRadius.vertical(
                                top: Radius.circular(AppTheme.radiusSheet),
                              ),
                            ),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.stretch,
                              children: [
                                Text(
                                  cashier.name ?? 'Kasir',
                                  textAlign: TextAlign.center,
                                  style: AppTheme.pageTitle,
                                ),
                                const SizedBox(height: 2),
                                Text(
                                  identity.isSolo
                                      ? 'Solo Lokal'
                                      : (cashier.role ?? 'CASHIER'),
                                  textAlign: TextAlign.center,
                                  style: AppTheme.meta,
                                ),
                                const SizedBox(height: 24),
                                Text(
                                  'Terminal Status',
                                  style: AppTheme.sectionTitle,
                                ),
                                const SizedBox(height: 10),
                                ListCard(
                                  children: [
                                    _kv('Outlet', identity.outletLabel),
                                    _kv('Company', identity.companyLabel),
                                    FutureBuilder<String>(
                                      future: security.getOrCreateDeviceFingerprint(),
                                      builder: (context, snapshot) {
                                        final id = snapshot.data;
                                        final short = id == null || id.length < 8
                                            ? '-'
                                            : id.substring(0, 8).toUpperCase();
                                        return _kv('Device ID', short);
                                      },
                                    ),
                                    if (!identity.isSolo) ...[
                                      _kv(
                                        'Offline Queue',
                                        queued == 0
                                            ? 'Synced'
                                            : '$queued Orders Queued',
                                        tone: queued == 0
                                            ? PillTone.success
                                            : PillTone.warn,
                                      ),
                                      _kv('Last Sync', lastSync),
                                    ] else
                                      _kv(
                                        'Mode',
                                        'Solo UMKM (Lokal)',
                                        tone: PillTone.success,
                                      ),
                                  ],
                                ),
                                const SizedBox(height: 16),
                                ListCard(
                                  children: [
                                    if (!identity.isSolo) ...[
                                      _actionRow(
                                        icon: Icons.person_add_outlined,
                                        label: 'Tambah / Daftar Kasir',
                                        onTap: () => Navigator.of(context).push(
                                          smoothRoute(const SignInScreen()),
                                        ),
                                      ),
                                      _actionRow(
                                        icon: Icons.qr_code_scanner_outlined,
                                        label: 'Pasang Ulang Perangkat',
                                        onTap: () => Navigator.of(context).push(
                                          smoothRoute(const PairDeviceScreen()),
                                        ),
                                      ),
                                    ],
                                    _actionRow(
                                      icon: Icons.swap_horiz,
                                      label: 'Ganti Mode Setup (Solo / Tim)',
                                      onTap: () =>
                                          _resetToSetupMode(context, ref, db),
                                    ),
                                  ],
                                ),
                                const SizedBox(height: 24),
                                ElevatedButton(
                                  onPressed: () => Navigator.of(context).pop(),
                                  child: const Text('Enter To POS'),
                                ),
                                const SizedBox(height: 10),
                                OutlinedButton.icon(
                                  onPressed: () async {
                                    await security.clearTerminalData();
                                    await db.clearLocalSessionData();
                                    ref.read(cashierProvider.notifier).logout();
                                    await ref
                                        .read(terminalIdentityProvider.notifier)
                                        .refresh();
                                    if (!context.mounted) return;
                                    Navigator.of(context).pushAndRemoveUntil(
                                      smoothRoute(const SetupModeScreen()),
                                      (route) => false,
                                    );
                                  },
                                  style: OutlinedButton.styleFrom(
                                    backgroundColor: AppTheme.dangerSoft,
                                    foregroundColor: AppTheme.danger,
                                    side: const BorderSide(
                                      color: AppTheme.danger,
                                    ),
                                  ),
                                  icon: const Icon(Icons.logout, size: 18),
                                  label: const Text('Log Out'),
                                ),
                              ],
                            ),
                          ),
                        ],
                      ),
                      Positioned(
                        top: 80,
                        left: 0,
                        right: 0,
                        child: Center(
                          child: Container(
                            width: 160,
                            height: 160,
                            decoration: BoxDecoration(
                              shape: BoxShape.circle,
                              color: AppTheme.ink,
                              border: Border.all(
                                color: AppTheme.canvas,
                                width: 4,
                              ),
                            ),
                            child: const Icon(
                              Icons.person_outline,
                              size: 48,
                              color: AppTheme.inkSubtle,
                            ),
                          ),
                        ),
                      ),
                    ],
                  ),
                );
              },
            );
          },
        ),
      ),
    );
  }

  Widget _kv(String label, String value, {PillTone? tone}) {
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
      child: Row(
        children: [
          Expanded(
            child: Text(
              label,
              style: AppTheme.body.copyWith(color: AppTheme.inkMuted),
            ),
          ),
          if (tone != null)
            StatusPill(label: value, tone: tone)
          else
            Text(value, style: AppTheme.row),
        ],
      ),
    );
  }

  Widget _actionRow({
    required IconData icon,
    required String label,
    required VoidCallback onTap,
  }) {
    return InkWell(
      onTap: onTap,
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
        child: Row(
          children: [
            Icon(icon, size: 20, color: AppTheme.inkMuted),
            const SizedBox(width: 12),
            Expanded(child: Text(label, style: AppTheme.row)),
            const Icon(Icons.chevron_right, size: 20, color: AppTheme.inkMuted),
          ],
        ),
      ),
    );
  }
}
