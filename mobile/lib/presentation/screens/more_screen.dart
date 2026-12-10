import 'dart:io';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:path_provider/path_provider.dart';
import 'package:share_plus/share_plus.dart';
import '../../core/constants/api_constants.dart';
import '../../core/l10n/l10n_ext.dart';
import '../../core/theme/app_theme.dart';
import '../../core/utils/responsive.dart';
import '../../data/local/database.dart';
import '../../services/json_backup_service.dart';
import '../providers/app_providers.dart';
import '../widgets/app_ui.dart';
import 'account_screen.dart';
import 'pin_lock_screen.dart';
import 'setup_mode_screen.dart';
import 'shift_modal.dart';
import 'sync_status_sheet.dart';

class MoreScreen extends ConsumerWidget {
  const MoreScreen({super.key});

  Future<void> _exportJsonBackup(BuildContext context, WidgetRef ref, AppDatabase db) async {
    try {
      final storeInfo = await ref.read(pinSecurityProvider).getStoreInfo();
      final jsonStr = await JsonBackupService().exportToJson(db, storeInfo: storeInfo);
      final dir = await getTemporaryDirectory();
      final stamp = DateTime.now().toIso8601String().replaceAll(':', '-').split('.').first;
      final file = File('${dir.path}/chryspar_backup_$stamp.json');
      await file.writeAsString(jsonStr);
      await Share.shareXFiles(
        [XFile(file.path)],
        subject: 'Backup Chryspar Solo',
      );
    } catch (e) {
      if (!context.mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Gagal export backup: $e'), backgroundColor: AppTheme.danger),
      );
    }
  }

  Future<void> _importJsonBackup(BuildContext context, WidgetRef ref, AppDatabase db) async {
    final raw = await showDialog<String>(
      context: context,
      builder: (_) => const _ImportJsonDialog(),
    );
    if (raw == null || raw.isEmpty) return;

    try {
      final counts = await JsonBackupService().importFromJson(db, raw);
      await ref.read(activeShiftProvider.notifier).refreshActiveShift();
      if (!context.mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            'Restore selesai: ${counts['products']} produk, ${counts['orders']} order.',
          ),
          backgroundColor: AppTheme.success,
        ),
      );
    } catch (e) {
      if (!context.mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Gagal restore JSON: $e'), backgroundColor: AppTheme.danger),
      );
    }
  }

  Future<void> _resetToSetupMode(BuildContext context, WidgetRef ref, AppDatabase db) async {
    final l10n = context.l10n;
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (dialogCtx) => AlertDialog(
        title: Text(l10n.moreResetDialogTitle),
        content: Text(l10n.moreResetDialogBody),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(dialogCtx).pop(false),
            child: Text(l10n.commonCancel),
          ),
          ElevatedButton(
            onPressed: () => Navigator.of(dialogCtx).pop(true),
            child: Text(l10n.commonReset),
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
      MaterialPageRoute(builder: (_) => const SetupModeScreen()),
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
    final profileUserId = cashier.id ?? (identity.isSolo ? 'solo' : '');

    return StreamBuilder<LocalUserProfile?>(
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
          stream: (db.select(db.syncOutbox)..where((tbl) => tbl.status.equals('PENDING'))).watch(),
          builder: (context, snapshot) {
            final queued = snapshot.data?.length ?? 0;

            return SingleChildScrollView(
              child: Stack(
                children: [
                  Column(
                    children: [
                      Container(
                        height: 160,
                        decoration: const BoxDecoration(color: AppTheme.ink),
                      ),
                      Container(
                        padding: const EdgeInsets.fromLTRB(16, 96, 16, 24),
                        decoration: const BoxDecoration(
                          color: AppTheme.canvas,
                          borderRadius: BorderRadius.vertical(top: Radius.circular(AppTheme.radiusSheet)),
                        ),
                        child: ResponsiveCenter(
                          maxWidth: 640,
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.stretch,
                            children: [
                              Column(
                              children: [
                                Text(
                                  displayName,
                                  textAlign: TextAlign.center,
                                  style: AppTheme.pageTitle,
                                ),
                                const SizedBox(height: 2),
                                Text(
                                  '${identity.isSolo ? l10n.pinSoloLocalBadge : identity.companyLabel} · ${identity.outletLabel}',
                                  textAlign: TextAlign.center,
                                  style: AppTheme.meta,
                                ),
                              ],
                            ),
                            const SizedBox(height: 20),
                            Text(l10n.moreShiftSection, style: AppTheme.sectionTitle),
                            const SizedBox(height: 10),
                            ListCard(
                              children: [
                                _MenuRow(
                                  icon: Icons.point_of_sale_outlined,
                                  label: l10n.moreCloseShift,
                                  onTap: () => showAdaptiveSheet(
                                    context: context,
                                    builder: (_) => const ShiftModal(isOpening: false),
                                  ),
                                ),
                                _MenuRow(
                                  icon: Icons.lock_open_outlined,
                                  label: l10n.moreOpenRegister,
                                  onTap: () => showAdaptiveSheet(
                                    context: context,
                                    builder: (_) => const ShiftModal(isOpening: true),
                                  ),
                                ),
                              ],
                            ),
                            if (identity.isSolo) ...[
                              const SizedBox(height: 20),
                              Text(l10n.moreBackupSection, style: AppTheme.sectionTitle),
                              const SizedBox(height: 10),
                              ListCard(
                                children: [
                                  _MenuRow(
                                    icon: Icons.upload_file_outlined,
                                    label: l10n.moreExportBackup,
                                    onTap: () => _exportJsonBackup(context, ref, db),
                                  ),
                                  _MenuRow(
                                    icon: Icons.restore_page_outlined,
                                    label: l10n.moreRestoreBackup,
                                    onTap: () => _importJsonBackup(context, ref, db),
                                  ),
                                ],
                              ),
                            ] else ...[
                              const SizedBox(height: 20),
                              Text(l10n.moreHardwareSection, style: AppTheme.sectionTitle),
                              const SizedBox(height: 10),
                              ListCard(
                                children: [
                                  _MenuRow(
                                    icon: Icons.sync_disabled_outlined,
                                    label: l10n.moreOfflineQueue,
                                    trailing: queued == 0
                                        ? StatusPill(label: l10n.moreSynced, tone: PillTone.success)
                                        : StatusPill(label: l10n.moreQueuedCount(queued), tone: PillTone.warn),
                                    onTap: () => showAdaptiveSheet(
                                      context: context,
                                      builder: (_) => const SyncStatusSheet(),
                                    ),
                                  ),
                                ],
                              ),
                            ],
                            const SizedBox(height: 20),
                            Text(l10n.moreSessionSection, style: AppTheme.sectionTitle),
                            const SizedBox(height: 10),
                            ListCard(
                              children: [
                                _MenuRow(
                                  icon: Icons.manage_accounts_outlined,
                                  label: l10n.moreAccountSetting,
                                  onTap: () => Navigator.of(context).push(
                                    MaterialPageRoute(builder: (_) => const AccountScreen()),
                                  ),
                                ),
                                _MenuRow(
                                  icon: Icons.language_outlined,
                                  label: l10n.languageLabel,
                                  trailing: StatusPill(
                                    label: locale.languageCode.toUpperCase(),
                                    tone: PillTone.neutral,
                                  ),
                                  onTap: () => showLanguagePickerDialog(
                                    context,
                                    currentCode: locale.languageCode,
                                    onSelected: (code) =>
                                        ref.read(localeProvider.notifier).setLocale(code),
                                  ),
                                ),
                                _MenuRow(
                                  icon: Icons.lock_outline,
                                  label: l10n.moreLockScreen,
                                  onTap: () {
                                    ref.read(cashierProvider.notifier).logout();
                                    Navigator.of(context).pushAndRemoveUntil(
                                      MaterialPageRoute(builder: (_) => const PinLockScreen()),
                                      (route) => false,
                                    );
                                  },
                                ),
                                _MenuRow(
                                  icon: Icons.swap_horiz,
                                  label: l10n.moreSwitchSetupMode,
                                  onTap: () => _resetToSetupMode(context, ref, db),
                                ),
                              ],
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
                          border: Border.all(color: AppTheme.canvas, width: 3),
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

class _ImportJsonDialog extends StatefulWidget {
  const _ImportJsonDialog();

  @override
  State<_ImportJsonDialog> createState() => _ImportJsonDialogState();
}

class _ImportJsonDialogState extends State<_ImportJsonDialog> {
  final TextEditingController _controller = TextEditingController();

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      title: const Text('Restore Backup JSON'),
      content: TextField(
        controller: _controller,
        maxLines: 8,
        decoration: const InputDecoration(
          hintText: 'Tempel isi file JSON backup di sini...',
        ),
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.of(context).pop(),
          child: const Text('Batal'),
        ),
        ElevatedButton(
          onPressed: () => Navigator.of(context).pop(_controller.text.trim()),
          child: const Text('Restore'),
        ),
      ],
    );
  }
}
