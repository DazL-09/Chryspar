import 'dart:io';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';
import '../../core/constants/api_constants.dart';
import '../../core/l10n/l10n_ext.dart';
import '../../core/theme/app_theme.dart';
import '../../core/utils/responsive.dart';
import '../../data/local/database.dart';
import '../providers/app_providers.dart';
import '../widgets/app_ui.dart';
import '../widgets/auth_ui.dart';
import 'edit_profile_screen.dart';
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
    final l10n = context.l10n;
    final locale = ref.watch(localeProvider);
    final cashier = ref.watch(cashierProvider);
    final identity = ref.watch(terminalIdentityProvider);
    final db = ref.watch(databaseProvider);
    final security = ref.watch(pinSecurityProvider);
    final profileUserId = cashier.id ?? (identity.isSolo ? 'solo' : '');

    return Scaffold(
      backgroundColor: AppTheme.ink,
      body: SafeArea(
        bottom: false,
        child: StreamBuilder<LocalUserProfile?>(
          stream: profileUserId.isEmpty
              ? Stream.value(null)
              : db.watchUserProfile(profileUserId),
          builder: (context, profileSnapshot) {
            final profile = profileSnapshot.data;
            final displayName = (profile?.name ?? '').isNotEmpty
                ? profile!.name
                : (cashier.name ?? 'Kasir');
            final avatarUrl = profile?.avatarUrl;

            return StreamBuilder<List<SyncOutboxData>>(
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
                                        FutureBuilder<String>(
                                          future: security.getOrCreateDeviceFingerprint(),
                                          builder: (context, snapshot) {
                                            final id = snapshot.data;
                                            final short = id == null || id.length < 8
                                                ? '-'
                                                : id.substring(0, 8).toUpperCase();
                                            return _kv(l10n.accountDeviceId, short);
                                          },
                                        ),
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
                                          icon: Icons.edit_outlined,
                                          label: l10n.accountEditProfile,
                                          onTap: () => Navigator.of(context).push(
                                            smoothRoute(const EditProfileScreen()),
                                          ),
                                        ),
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
                                        if (!identity.isSolo) ...[
                                          _actionRow(
                                            icon: Icons.person_add_outlined,
                                            label: l10n.accountAddCashier,
                                            onTap: () => Navigator.of(context).push(
                                              smoothRoute(const SignInScreen()),
                                            ),
                                          ),
                                          _actionRow(
                                            icon: Icons.qr_code_scanner_outlined,
                                            label: l10n.accountRePairDevice,
                                            onTap: () => Navigator.of(context).push(
                                              smoothRoute(const PairDeviceScreen()),
                                            ),
                                          ),
                                        ],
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
                                  child: _buildAvatarContent(avatarUrl),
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
            );
          },
        ),
      ),
    );
  }

  Widget _buildAvatarContent(String? avatarUrl) {
    final trimmed = (avatarUrl ?? '').trim();
    const fallback = Icon(
      Icons.person_outline,
      size: 48,
      color: AppTheme.inkSubtle,
    );
    if (trimmed.isEmpty) return fallback;

    if (trimmed.startsWith('http://') ||
        trimmed.startsWith('https://') ||
        trimmed.startsWith('/uploads/')) {
      final url = trimmed.startsWith('/uploads/')
          ? '${ApiConstants.defaultBaseUrl}$trimmed'
          : trimmed;
      return Image.network(
        url,
        width: 160,
        height: 160,
        fit: BoxFit.cover,
        errorBuilder: (_, _, _) => fallback,
      );
    }

    final file = File(trimmed);
    if (!file.existsSync()) return fallback;
    return Image.file(
      file,
      width: 160,
      height: 160,
      fit: BoxFit.cover,
      errorBuilder: (_, _, _) => fallback,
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
