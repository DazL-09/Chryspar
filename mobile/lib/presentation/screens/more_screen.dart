import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/auth/roles.dart';
import '../../core/theme/app_theme.dart';
import '../../data/local/database.dart';
import '../providers/app_providers.dart';
import '../widgets/app_ui.dart';
import 'account_screen.dart';
import 'owner_analytics_screen.dart';
import 'device_screen.dart';
import 'pin_lock_screen.dart';
import 'pair_device_screen.dart';
import 'shift_modal.dart';
import 'sync_status_sheet.dart';

/// Settings hub: shift, sync queue and back-office entry points.
class MoreScreen extends ConsumerWidget {
  const MoreScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final cashier = ref.watch(cashierProvider);
    final identity = ref.watch(terminalIdentityProvider);
    final db = ref.watch(databaseProvider);
    final isManager = isManagerRole(cashier.role);

    return StreamBuilder<List<SyncOutboxData>>(
      stream: (db.select(db.syncOutbox)..where((tbl) => tbl.status.equals('PENDING'))).watch(),
      builder: (context, snapshot) {
        final queued = snapshot.data?.length ?? 0;

        return ListView(
          padding: EdgeInsets.zero,
          children: [
            Stack(
              children: [
                Container(
                  height: 160,
                  decoration: const BoxDecoration(color: AppTheme.ink),
                  padding: const EdgeInsets.fromLTRB(16, 16, 16, 16),
                  alignment: Alignment.topRight,
                  child: Text('More', style: AppTheme.pageTitle.copyWith(color: Colors.white)),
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
                        border: Border.all(color: AppTheme.canvas, width: 3),
                      ),
                      child: const Icon(Icons.person_outline, size: 48, color: AppTheme.inkSubtle),
                    ),
                  ),
                ),
              ],
            ),
            Container(
              padding: const EdgeInsets.fromLTRB(16, 96, 16, 24),
                decoration: const BoxDecoration(
                  color: AppTheme.canvas,
                  borderRadius: BorderRadius.vertical(top: Radius.circular(AppTheme.radiusSheet)),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    GestureDetector(
                      onTap: () => Navigator.of(context).push(
                        MaterialPageRoute(builder: (_) => const AccountScreen()),
                      ),
                      child: Column(
                        children: [
                          Text(
                            cashier.name ?? 'Kasir',
                            textAlign: TextAlign.center,
                            style: AppTheme.pageTitle,
                          ),
                          const SizedBox(height: 2),
                          Text(
                            '${cashier.role ?? 'CASHIER'} · ${identity.outletLabel}',
                            textAlign: TextAlign.center,
                            style: AppTheme.meta,
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(height: 20),
                    Text('Shift & Cash', style: AppTheme.sectionTitle),
                    const SizedBox(height: 10),
                    ListCard(
                      children: [
                        _MenuRow(
                          icon: Icons.point_of_sale_outlined,
                          label: 'Close Shift (Blind Count)',
                          onTap: () => showDialog(
                            context: context,
                            builder: (_) => const ShiftModal(isOpening: false),
                          ),
                        ),
                        _MenuRow(
                          icon: Icons.lock_open_outlined,
                          label: 'Open Register',
                          onTap: () => showDialog(
                            context: context,
                            builder: (_) => const ShiftModal(isOpening: true),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 20),
                    Text('Hardware & Sync', style: AppTheme.sectionTitle),
                    const SizedBox(height: 10),
                    ListCard(
                      children: [
                        _MenuRow(
                          icon: Icons.sync_disabled_outlined,
                          label: 'Offline Sync Queue',
                          trailing: queued == 0
                              ? const StatusPill(label: 'Synced', tone: PillTone.success)
                              : StatusPill(label: '$queued Queued', tone: PillTone.warn),
                          onTap: () => showModalBottomSheet(
                            context: context,
                            builder: (_) => const SyncStatusSheet(),
                          ),
                        ),
                      ],
                    ),
                    if (isManager) ...[
                      const SizedBox(height: 20),
                      Text('Back-Office', style: AppTheme.sectionTitle),
                      const SizedBox(height: 10),
                      ListCard(
                        children: [
                          _MenuRow(
                            icon: Icons.bar_chart_outlined,
                            label: 'Owner Dashboard',
                            onTap: () => Navigator.of(context).push(
                              MaterialPageRoute(builder: (_) => const OwnerAnalyticsScreen()),
                            ),
                          ),
                          _MenuRow(
                            icon: Icons.qr_code_scanner_outlined,
                            label: 'Pasang Ulang Perangkat',
                            onTap: () => Navigator.of(context).push(
                              MaterialPageRoute(builder: (_) => const PairDeviceScreen()),
                            ),
                          ),
                          _MenuRow(
                            icon: Icons.devices_other_outlined,
                            label: 'Perangkat & Outlet',
                            onTap: () => Navigator.of(context).push(
                              MaterialPageRoute(builder: (_) => const DeviceScreen()),
                            ),
                          ),
                        ],
                      ),
                    ],
                    const SizedBox(height: 20),
                    Text('Sesi', style: AppTheme.sectionTitle),
                    const SizedBox(height: 10),
                    ListCard(
                      children: [
                        _MenuRow(
                          icon: Icons.lock_outline,
                          label: 'Lock Screen',
                          onTap: () {
                            ref.read(cashierProvider.notifier).logout();
                            Navigator.of(context).pushAndRemoveUntil(
                              MaterialPageRoute(builder: (_) => const PinLockScreen()),
                              (route) => false,
                            );
                          },
                        ),
                      ],
                    ),
                  ],
                ),
            ),
          ],
        );
      },
    );
  }
}

class _MenuRow extends StatelessWidget {
  const _MenuRow({required this.icon, required this.label, this.trailing, this.onTap});

  final IconData icon;
  final String label;
  final Widget? trailing;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 16),
        child: Row(
          children: [
            Icon(icon, size: 20, color: AppTheme.inkMuted),
            const SizedBox(width: 12),
            Expanded(child: Text(label, style: AppTheme.row)),
            ?trailing,
            const SizedBox(width: 6),
            const Icon(Icons.chevron_right, size: 20, color: AppTheme.inkMuted),
          ],
        ),
      ),
    );
  }
}
