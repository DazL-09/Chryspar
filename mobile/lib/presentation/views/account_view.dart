import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';
import '../../core/l10n/l10n_ext.dart';
import '../../core/theme/app_theme.dart';
import '../../core/utils/responsive.dart';
import '../../data/local/database.dart';
import '../providers/app_providers.dart';
import '../viewmodels/profile_viewmodel.dart';
import '../widgets/app_ui.dart';
import '../widgets/auth_ui.dart';
import 'setup_mode_view.dart';

/// Account & terminal status screen matching Figma node 472:933.
class AccountView extends ConsumerWidget {
  const AccountView({super.key});

  Future<void> _resetToSetupMode(
    BuildContext context,
    WidgetRef ref,
    AppDatabase db,
  ) async {
    final l10n = context.l10n;
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (dialogCtx) => AlertDialog(
        title: Text(l10n.accountResetTitle),
        content: Text(l10n.accountResetBody),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(dialogCtx).pop(false),
            child: Text(l10n.commonCancel),
          ),
          ElevatedButton(
            onPressed: () => Navigator.of(dialogCtx).pop(true),
            child: Text(l10n.commonContinue),
          ),
        ],
      ),
    );
    if (confirmed != true) return;

    if (!ref.read(terminalIdentityProvider).isSolo) {
      final pending = await db.getUnsyncedOutbox();
      if (pending.isNotEmpty) {
        if (!context.mounted) return;
        final syncFirst = await showUnsyncedSyncDialog(context, pending.length);
        if (!syncFirst || !context.mounted) return;
        await ref.read(syncWorkerProvider).flushOutbox();
        final stillPending = await db.getUnsyncedOutbox();
        if (stillPending.isNotEmpty) {
          if (!context.mounted) return;
          ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(content: Text('Masih ada data yang belum tersinkronisasi. Logout dibatalkan.')),
          );
          return;
        }
      }
    }

    await ref.read(pinSecurityProvider).clearTerminalData();
    await db.clearLocalSessionData();
    ref.read(cartProvider.notifier).clear();
    ref.read(cashierProvider.notifier).logout();
    await ref.read(activeShiftProvider.notifier).refreshActiveShift();
    await ref.read(terminalIdentityProvider.notifier).refresh();
    if (!context.mounted) return;
    Navigator.of(context).pushAndRemoveUntil(
      smoothRoute(const SetupModeView()),
      (route) => false,
    );
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final locale = ref.watch(localeProvider);
    final cashier = ref.watch(cashierProvider);
    final identity = ref.watch(terminalIdentityProvider);
    final db = ref.watch(databaseProvider);
    final security = ref.watch(pinSecurityProvider);
    final profileUserId = cashier.id ?? (identity.isSolo ? 'solo' : '');
    final profile = ref.watch(userProfileStreamProvider(profileUserId)).value;
    final displayName = (profile?.name ?? '').isNotEmpty
        ? profile!.name
        : (cashier.name ?? 'Kasir');
    final avatarUrl = profile?.avatarUrl;
    final queued = ref.watch(pendingOutboxProvider).value?.length ?? 0;
    final orders = ref.watch(allOrdersProvider).value ?? [];
    final synced = orders.where((o) => o.isSynced).toList();
    final lastSync = synced.isEmpty
        ? '-'
        : DateFormat('dd MMM HH:mm').format(synced.first.createdAt);
    final deviceId = ref.watch(deviceFingerprintProvider).value;
    final shortDeviceId = deviceId == null || deviceId.length < 8
        ? '-'
        : deviceId.substring(0, 8).toUpperCase();

    return Scaffold(
      backgroundColor: AppTheme.ink,
      body: SafeArea(
        bottom: false,
        child: SingleChildScrollView(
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
                                      tooltip: l10n.commonBack,
                                    ),
                                    Expanded(
                                      child: Text(
                                        l10n.accountTitle,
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
                                child: ResponsiveCenter(
                                  maxWidth: 640,
                                  child: Column(
                                    crossAxisAlignment: CrossAxisAlignment.stretch,
                                    children: [
                                    Text(
                                      displayName,
                                      textAlign: TextAlign.center,
                                      style: AppTheme.pageTitle,
                                    ),
                                    const SizedBox(height: 2),
                                    Text(
                                      identity.isSolo
                                          ? l10n.pinSoloLocalBadge
                                          : (cashier.role ?? 'CASHIER'),
                                      textAlign: TextAlign.center,
                                      style: AppTheme.meta,
                                    ),
                                    const SizedBox(height: 24),
                                    Text(
                                      l10n.accountTerminalStatus,
                                      style: AppTheme.sectionTitle,
                                    ),
                                    const SizedBox(height: 10),
                                    ListCard(
                                      children: [
                                        _kv(l10n.accountOutlet, identity.outletLabel),
                                        _kv(l10n.accountCompany, identity.companyLabel),
                                        _kv(l10n.accountDeviceId, shortDeviceId),
                                        if (!identity.isSolo) ...[
                                          _kv(
                                            l10n.moreOfflineQueue,
                                            queued == 0
                                                ? l10n.moreSynced
                                                : l10n.moreQueuedCount(queued),
                                            tone: queued == 0
                                                ? PillTone.success
                                                : PillTone.warn,
                                          ),
                                          _kv('Last Sync', lastSync),
                                        ] else
                                          _kv(
                                            l10n.accountMode,
                                            l10n.accountModeSoloValue,
                                            tone: PillTone.success,
                                          ),
                                      ],
                                    ),
                                    const SizedBox(height: 16),
                                    ListCard(
                                      children: [
                                        _actionRow(
                                          icon: Icons.language_outlined,
                                          label: '${l10n.languageLabel} (${locale.languageCode.toUpperCase()})',
                                          onTap: () => showLanguagePickerDialog(
                                            context,
                                            currentCode: locale.languageCode,
                                            onSelected: (code) =>
                                                ref.read(localeProvider.notifier).setLocale(code),
                                          ),
                                        ),
                                        _actionRow(
                                          icon: Icons.swap_horiz,
                                          label: l10n.moreSwitchSetupMode,
                                          onTap: () =>
                                              _resetToSetupMode(context, ref, db),
                                        ),
                                      ],
                                    ),
                                    const SizedBox(height: 24),
                                    ElevatedButton(
                                      onPressed: () => Navigator.of(context).pop(),
                                      child: Text(l10n.accountEnterPos),
                                    ),
                                    const SizedBox(height: 10),
                                    OutlinedButton.icon(
                                      onPressed: identity.isSolo
                                          ? () => _resetToSetupMode(context, ref, db)
                                          : () async {
                                              final pending = await db.getPendingOutbox();
                                              if (pending.isNotEmpty) {
                                                if (!context.mounted) return;
                                                final syncFirst =
                                                    await showUnsyncedSyncDialog(context, pending.length);
                                                if (!syncFirst || !context.mounted) return;
                                                await ref.read(syncWorkerProvider).flushOutbox();
                                                final stillPending = await db.getPendingOutbox();
                                                if (stillPending.isNotEmpty) {
                                                  if (!context.mounted) return;
                                                  ScaffoldMessenger.of(context).showSnackBar(
                                                    const SnackBar(
                                                      content: Text(
                                                          'Masih ada data yang belum tersinkronisasi. Logout dibatalkan.'),
                                                    ),
                                                  );
                                                  return;
                                                }
                                              }
                                              await security.clearTerminalData();
                                              await db.clearLocalSessionData();
                                              ref.read(cashierProvider.notifier).logout();
                                              await ref
                                                  .read(terminalIdentityProvider.notifier)
                                                  .refresh();
                                              if (!context.mounted) return;
                                              Navigator.of(context).pushAndRemoveUntil(
                                                smoothRoute(const SetupModeView()),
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
                                      icon: Icon(
                                        identity.isSolo
                                            ? Icons.delete_forever_outlined
                                            : Icons.logout,
                                        size: 18,
                                      ),
                                      label: Text(
                                        identity.isSolo
                                            ? l10n.accountDeleteAllData
                                            : l10n.accountLogOut,
                                      ),
                                    ),
                                  ],
                                ),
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
                                child: ClipOval(
                                  child: ProfileAvatarImage(
                                    avatarUrl: avatarUrl,
                                    serverUrlFuture: ref.watch(serverUrlFutureProvider.future),
                                  ),
                                ),
                              ),
                            ),
                          ),
                        ],
                      ),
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
