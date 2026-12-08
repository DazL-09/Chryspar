import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';
import '../../core/theme/app_theme.dart';
import '../../data/local/database.dart';
import '../providers/app_providers.dart';
import '../widgets/app_ui.dart';
import 'pin_lock_screen.dart';

/// Terminal status and session actions for the logged-in cashier.
class AccountScreen extends ConsumerWidget {
  const AccountScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final cashier = ref.watch(cashierProvider);
    final identity = ref.watch(terminalIdentityProvider);
    final db = ref.watch(databaseProvider);
    final security = ref.watch(pinSecurityProvider);

    return Column(
      children: [
        Container(
          height: 170,
          decoration: const BoxDecoration(color: AppTheme.ink),
          child: Column(
            children: [
              Row(
                children: [
                  IconButton(
                    onPressed: () => Navigator.of(context).pop(),
                    icon: const Icon(Icons.arrow_back, color: Colors.white),
                    tooltip: 'Kembali',
                  ),
                  Expanded(
                    child: Text(
                      'Account',
                      textAlign: TextAlign.center,
                      style: AppTheme.pageTitle.copyWith(color: Colors.white),
                    ),
                  ),
                  const SizedBox(width: 48),
                ],
              ),
              const Spacer(),
              Container(
                width: 120,
                height: 120,
                decoration: BoxDecoration(
                  shape: BoxShape.circle,
                  border: Border.all(color: Colors.white, width: 3),
                ),
                child: const Icon(Icons.person_outline, size: 40, color: AppTheme.inkSubtle),
              ),
              const Spacer(),
            ],
          ),
        ),
        Expanded(
          child: Transform.translate(
            offset: const Offset(0, -28),
            child: Container(
              padding: const EdgeInsets.fromLTRB(16, 48, 16, 16),
              decoration: const BoxDecoration(
                color: AppTheme.canvas,
                borderRadius: BorderRadius.vertical(top: Radius.circular(AppTheme.radiusSheet)),
              ),
              child: StreamBuilder<List<SyncOutboxData>>(
                stream: (db.select(db.syncOutbox)..where((tbl) => tbl.status.equals('PENDING'))).watch(),
                builder: (context, outboxSnapshot) {
                  final queued = outboxSnapshot.data?.length ?? 0;
                  return StreamBuilder<List<LocalOrder>>(
                    stream: db.watchOrders(),
                    builder: (context, orderSnapshot) {
                      final orders = orderSnapshot.data ?? [];
                      final synced = orders.where((o) => o.isSynced).toList();
                      final lastSync = synced.isEmpty ? '-' : DateFormat('dd MMM HH:mm').format(synced.first.createdAt);

                      return Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          Text(
                            cashier.name ?? 'Kasir',
                            textAlign: TextAlign.center,
                            style: AppTheme.pageTitle,
                          ),
                          const SizedBox(height: 2),
                          Text(
                            cashier.role ?? 'CASHIER',
                            textAlign: TextAlign.center,
                            style: AppTheme.meta,
                          ),
                          const SizedBox(height: 24),
                          Text('Terminal Status', style: AppTheme.sectionTitle),
                          const SizedBox(height: 10),
                          ListCard(
                            children: [
                              _kv('Outlet', identity.outletLabel),
                              _kv('Company', identity.companyLabel),
                              FutureBuilder<String>(
                                future: security.getOrCreateDeviceFingerprint(),
                                builder: (context, snapshot) {
                                  final id = snapshot.data;
                                  final short = id == null || id.length < 8 ? '-' : id.substring(0, 8).toUpperCase();
                                  return _kv('Device ID', short);
                                },
                              ),
                              _kv(
                                'Offline Queue',
                                queued == 0 ? 'Synced' : '$queued Orders Queued',
                                tone: queued == 0 ? PillTone.success : PillTone.warn,
                              ),
                              _kv('Last Sync', lastSync),
                            ],
                          ),
                          const Spacer(),
                          ElevatedButton(
                            onPressed: () => Navigator.of(context).pop(),
                            child: const Text('Enter To POS'),
                          ),
                          const SizedBox(height: 10),
                          OutlinedButton.icon(
                            onPressed: () {
                              ref.read(cashierProvider.notifier).logout();
                              Navigator.of(context).pushAndRemoveUntil(
                                MaterialPageRoute(builder: (_) => const PinLockScreen()),
                                (route) => false,
                              );
                            },
                            style: OutlinedButton.styleFrom(
                              backgroundColor: AppTheme.dangerSoft,
                              foregroundColor: AppTheme.danger,
                              side: const BorderSide(color: AppTheme.danger),
                            ),
                            icon: const Icon(Icons.logout, size: 18),
                            label: const Text('Log Out'),
                          ),
                        ],
                      );
                    },
                  );
                },
              ),
            ),
          ),
        ),
      ],
    );
  }

  Widget _kv(String label, String value, {PillTone? tone}) {
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 16),
      child: Row(
        children: [
          Expanded(child: Text(label, style: AppTheme.body.copyWith(color: AppTheme.inkMuted))),
          if (tone != null)
            StatusPill(label: value, tone: tone)
          else
            Flexible(
              child: Text(
                value,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: AppTheme.row,
              ),
            ),
        ],
      ),
    );
  }
}
