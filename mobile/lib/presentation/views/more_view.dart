import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:path_provider/path_provider.dart';
import 'package:share_plus/share_plus.dart';

import '../../core/l10n/l10n_ext.dart';
import '../../core/theme/app_theme.dart';
import '../../core/utils/currency_formatter.dart';
import '../../core/utils/responsive.dart';
import '../../data/local/database.dart';
import '../../services/json_backup_service.dart';
import '../providers/app_providers.dart';
import '../viewmodels/profile_viewmodel.dart';
import '../widgets/app_ui.dart';
import '../widgets/auth_ui.dart';
import 'pin_lock_view.dart';
import 'setup_mode_view.dart';
import 'shift_modal.dart';
import 'sync_status_sheet.dart';

class MoreView extends ConsumerWidget {
  const MoreView({super.key});

  Future<void> _exportJsonBackup(
    BuildContext context,
    WidgetRef ref,
    AppDatabase db,
  ) async {
    try {
      final storeInfo = await ref.read(pinSecurityProvider).getStoreInfo();
      final jsonStr = await JsonBackupService().exportToJson(
        db,
        storeInfo: storeInfo,
      );
      final dir = await getTemporaryDirectory();
      final stamp = DateTime.now()
          .toIso8601String()
          .replaceAll(':', '-')
          .split('.')
          .first;
      final file = File('${dir.path}/chryspar_backup_$stamp.json');
      await file.writeAsString(jsonStr);
      await Share.shareXFiles([
        XFile(file.path),
      ], subject: 'Backup Chryspar Solo');
    } catch (e) {
      if (!context.mounted) return;
      showAppSnackBar(context, 'Gagal export backup: $e', backgroundColor: AppTheme.danger);
    }
  }

  Future<void> _importJsonBackup(
    BuildContext context,
    WidgetRef ref,
    AppDatabase db,
  ) async {
    final raw = await showDialog<String>(
      context: context,
      builder: (_) => const _ImportJsonDialog(),
    );
    if (raw == null || raw.isEmpty) return;

    try {
      final counts = await JsonBackupService().importFromJson(db, raw);
      try {
        final decoded = jsonDecode(raw);
        final backupStoreInfo = decoded is Map ? decoded['store_info'] : null;
        if (backupStoreInfo is Map && backupStoreInfo['currency_code'] is String) {
          await ref
              .read(pinSecurityProvider)
              .setStoreCurrencyCode(backupStoreInfo['currency_code'] as String);
          await ref.read(terminalIdentityProvider.notifier).refresh();
        }
      } catch (_) {}
      await ref.read(activeShiftProvider.notifier).refreshActiveShift();
      if (!context.mounted) return;
      showAppSnackBar(
        context,
        'Restore selesai: ${counts['products']} produk, ${counts['orders']} order.',
        backgroundColor: AppTheme.success,
      );
    } catch (e) {
      if (!context.mounted) return;
      showAppSnackBar(context, 'Gagal restore JSON: $e', backgroundColor: AppTheme.danger);
    }
  }

  Future<void> _pickSoloCurrency(BuildContext context, WidgetRef ref) async {
    final identity = ref.read(terminalIdentityProvider);
    final picked = await showDialog<String>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: const Text('Mata Uang'),
        content: SizedBox(
          width: 320,
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              for (final currency in CurrencyFormatter.supportedCurrencies.values)
                ListTile(
                  title: Text(currency.label),
                  trailing: currency.code == identity.currencyCode
                      ? const Icon(Icons.check, color: AppTheme.ink)
                      : null,
                  onTap: () => Navigator.of(dialogContext).pop(currency.code),
                ),
            ],
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(dialogContext).pop(),
            child: Text(context.l10n.commonCancel),
          ),
        ],
      ),
    );
    if (picked == null || picked == identity.currencyCode || !context.mounted) return;
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: const Text('Ganti Mata Uang?'),
        content: const Text(
          'Harga dan nominal tersimpan tidak dikonversi — hanya tampilannya yang berubah mengikuti mata uang baru.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(dialogContext).pop(false),
            child: Text(context.l10n.commonCancel),
          ),
          FilledButton(
            onPressed: () => Navigator.of(dialogContext).pop(true),
            child: const Text('Ganti Mata Uang'),
          ),
        ],
      ),
    );
    if (confirmed != true || !context.mounted) return;
    await ref.read(pinSecurityProvider).setStoreCurrencyCode(picked);
    await ref.read(terminalIdentityProvider.notifier).refresh();
    if (!context.mounted) return;
    showAppSnackBar(
      context,
      'Mata uang diganti ke ${CurrencyFormatter.supportedCurrencies[picked]?.label ?? picked}',
    );
  }

  Future<void> _showBackupOptions(
    BuildContext context,
    WidgetRef ref,
    AppDatabase db,
  ) async {
    final l10n = context.l10n;
    await showAdaptiveSheet(
      context: context,
      builder: (sheetCtx) => Padding(
        padding: const EdgeInsets.fromLTRB(24, 16, 24, 24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            _MenuRow(
              icon: Icons.upload_file_outlined,
              label: l10n.moreExportBackup,
              onTap: () {
                Navigator.of(sheetCtx).pop();
                _exportJsonBackup(context, ref, db);
              },
            ),
            _MenuRow(
              icon: Icons.restore_page_outlined,
              label: l10n.moreRestoreBackup,
              onTap: () {
                Navigator.of(sheetCtx).pop();
                _importJsonBackup(context, ref, db);
              },
            ),
          ],
        ),
      ),
    );
  }

  Widget _detailRow(String label, String value) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 10),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Expanded(
            child: Text(
              label,
              style: AppTheme.meta.copyWith(color: AppTheme.inkMuted),
            ),
          ),
          const SizedBox(width: 16),
          Flexible(
            child: Text(
              value,
              textAlign: TextAlign.right,
              style: AppTheme.row.copyWith(color: AppTheme.ink),
            ),
          ),
        ],
      ),
    );
  }

  Future<void> _showStoreCompanyInfo(
    BuildContext context,
    WidgetRef ref,
  ) async {
    final l10n = context.l10n;
    final cashier = ref.read(cashierProvider);
    final identity = ref.read(terminalIdentityProvider);
    final profileUserId = cashier.id ?? (identity.isSolo ? 'solo' : '');
    final profile = ref.read(userProfileStreamProvider(profileUserId)).value;
    if (!context.mounted) return;

    final roleLabel = switch ((cashier.role ?? '').toUpperCase()) {
      'OWNER' => 'Pemilik',
      'MANAGER' => 'Manajer',
      _ => 'Kasir',
    };
    final email = profile?.email ?? '';

    await showAdaptiveSheet(
      context: context,
      builder: (_) => Padding(
        padding: const EdgeInsets.fromLTRB(24, 16, 24, 24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            AdaptiveSheetHeader(
              icon: Icons.store_outlined,
              title: l10n.moreStoreCompanyInfo,
              iconColor: AppTheme.inkMuted,
              iconBgColor: AppTheme.fill,
            ),
            const SizedBox(height: 12),
            _detailRow(l10n.moreInfoRole, roleLabel),
            if (email.isNotEmpty) _detailRow(l10n.moreInfoEmail, email),
            _detailRow(l10n.moreInfoStore, identity.outletLabel),
            _detailRow(l10n.moreInfoCompany, identity.companyLabel),
            _detailRow(
              l10n.moreInfoMode,
              identity.isSolo
                  ? l10n.accountModeSoloValue
                  : l10n.setupModeTeamTitle,
            ),
          ],
        ),
      ),
    );
  }

  Future<void> _logoutOrReset(
    BuildContext context,
    WidgetRef ref,
    AppDatabase db,
  ) async {
    final l10n = context.l10n;
    final identity = ref.read(terminalIdentityProvider);
    if (identity.isSolo) {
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
      if (confirmed != true || !context.mounted) return;
    }

    if (!identity.isSolo) {
      final pending = await db.getUnsyncedOutbox();
      if (pending.isNotEmpty) {
        if (!context.mounted) return;
        final syncFirst = await showUnsyncedSyncDialog(context, pending.length);
        if (!syncFirst || !context.mounted) return;
        await ref.read(syncWorkerProvider).flushOutbox();
        final stillPending = await db.getUnsyncedOutbox();
        if (stillPending.isNotEmpty) {
          if (!context.mounted) return;
          showAppSnackBar(context, 'Masih ada data yang belum tersinkronisasi. Logout dibatalkan.');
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
    Navigator.of(
      context,
    ).pushAndRemoveUntil(smoothRoute(const SetupModeView()), (route) => false);
  }

  Future<void> _showCustomerSupport(BuildContext context) async {
    const supportEmail = 'mabdulazizx30@gmail.com';
    const channel = MethodChannel('chryspar/deep_link');
    try {
      final launched = await channel.invokeMethod<bool>('openMailto', {
        'email': supportEmail,
        'subject': 'Bantuan Chryspar POS',
      });
      if (launched == true) return;
    } catch (_) {}
    if (!context.mounted) return;
    await showDialog<void>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: const Text('Customer Support'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              'Butuh bantuan kendala kasir, pairing perangkat, atau sinkronisasi data? Hubungi tim kami:',
              style: AppTheme.body.copyWith(color: AppTheme.inkMuted),
            ),
            const SizedBox(height: 12),
            Container(
              width: double.infinity,
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: AppTheme.fill,
                borderRadius: BorderRadius.circular(12),
              ),
              child: const Row(
                children: [
                  Icon(Icons.email_outlined, size: 18, color: AppTheme.ink),
                  SizedBox(width: 8),
                  Expanded(
                    child: SelectableText(
                      supportEmail,
                      style: TextStyle(
                        fontWeight: FontWeight.w600,
                        color: AppTheme.ink,
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ],
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(dialogContext).pop(),
            child: const Text('Tutup'),
          ),
          FilledButton.icon(
            onPressed: () async {
              await Clipboard.setData(const ClipboardData(text: supportEmail));
              if (dialogContext.mounted) {
                Navigator.of(dialogContext).pop();
              }
              if (context.mounted) {
                showAppSnackBar(context, 'Email support disalin ke clipboard.');
              }
            },
            icon: const Icon(Icons.copy, size: 16),
            label: const Text('Salin Email'),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final locale = ref.watch(localeProvider);
    final identity = ref.watch(terminalIdentityProvider);
    final db = ref.watch(databaseProvider);
    final queued = ref.watch(pendingOutboxProvider).value?.length ?? 0;
    final activeShift = ref.watch(activeShiftProvider);
    final shiftOpen = activeShift != null;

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
                  borderRadius: BorderRadius.vertical(
                    top: Radius.circular(AppTheme.radiusSheet),
                  ),
                ),
                child: ResponsiveCenter(
                  maxWidth: 640,
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Column(
                        children: [
                          Text(
                            identity.outletLabel,
                            textAlign: TextAlign.center,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: AppTheme.pageTitle,
                          ),
                          const SizedBox(height: 2),
                          Text(
                            identity.isSolo
                                ? l10n.pinSoloLocalBadge
                                : identity.companyLabel,
                            textAlign: TextAlign.center,
                            style: AppTheme.meta,
                          ),
                        ],
                      ),
                      const SizedBox(height: 20),
                      _SectionHeader(label: l10n.moreShiftSection),
                      const SizedBox(height: 10),
                      ListCard(
                        children: [
                          if (!identity.isSolo) ...[
                            if (shiftOpen)
                              _MenuRow(
                                icon: Icons.point_of_sale_outlined,
                                label: l10n.moreCloseShift,
                                subtitle: l10n.moreCloseShiftSubtitle,
                                onTap: () => showAdaptiveSheet(
                                  context: context,
                                  builder: (_) =>
                                      const ShiftModal(isOpening: false),
                                ),
                              )
                            else
                              _MenuRow(
                                icon: Icons.lock_open_outlined,
                                label: l10n.moreOpenRegister,
                                onTap: () => showAdaptiveSheet(
                                  context: context,
                                  builder: (_) =>
                                      const ShiftModal(isOpening: true),
                                ),
                              ),
                          ],
                          _MenuRow(
                            icon: Icons.lock_outline,
                            label: l10n.moreLockScreen,
                            onTap: () {
                              ref.read(cashierProvider.notifier).logout();
                              Navigator.of(context).pushAndRemoveUntil(
                                MaterialPageRoute(
                                  builder: (_) => const PinLockView(),
                                ),
                                (route) => false,
                              );
                            },
                          ),
                        ],
                      ),
                      const SizedBox(height: 20),
                      _SectionHeader(label: l10n.moreHardwareSection),
                      const SizedBox(height: 10),
                      ListCard(
                        children: [
                          if (!identity.isSolo)
                            _MenuRow(
                              icon: Icons.sync_outlined,
                              label: l10n.moreOfflineQueue,
                              trailing: queued == 0
                                  ? Text(
                                      l10n.moreSynced,
                                      style: AppTheme.meta.copyWith(
                                        color: AppTheme.inkMuted,
                                      ),
                                    )
                                  : Container(
                                      padding: const EdgeInsets.symmetric(
                                        horizontal: 10,
                                        vertical: 4,
                                      ),
                                      decoration: BoxDecoration(
                                        color: AppTheme.ink,
                                        borderRadius: BorderRadius.circular(999),
                                      ),
                                      child: Text(
                                        '$queued',
                                        style: AppTheme.meta.copyWith(
                                          color: AppTheme.surface,
                                          fontWeight: FontWeight.w600,
                                        ),
                                      ),
                                    ),
                              onTap: () => showAdaptiveSheet(
                                context: context,
                                builder: (_) => const SyncStatusSheet(),
                              ),
                            ),
                          if (identity.isSolo)
                            _MenuRow(
                              icon: Icons.backup_outlined,
                              label: l10n.moreBackupRestore,
                              onTap: () => _showBackupOptions(context, ref, db),
                            ),
                          _MenuRow(
                            icon: Icons.store_outlined,
                            label: l10n.moreStoreCompanyInfo,
                            onTap: () => _showStoreCompanyInfo(context, ref),
                          ),
                          _MenuRow(
                            icon: Icons.support_agent_outlined,
                            label: 'Customer Support',
                            onTap: () => _showCustomerSupport(context),
                          ),
                        ],
                      ),
                      const SizedBox(height: 20),
                      _SectionHeader(label: l10n.moreSessionSection),
                      const SizedBox(height: 10),
                      ListCard(
                        children: [
                          _MenuRow(
                            icon: Icons.language_outlined,
                            label: l10n.languageLabel,
                            trailing: Text(
                              locale.languageCode == 'en'
                                  ? 'English'
                                  : 'Indonesia',
                              style: AppTheme.meta.copyWith(
                                color: AppTheme.inkMuted,
                              ),
                            ),
                            onTap: () => showLanguagePickerDialog(
                              context,
                              currentCode: locale.languageCode,
                              onSelected: (code) => ref
                                  .read(localeProvider.notifier)
                                  .setLocale(code),
                            ),
                          ),
                          if (identity.isSolo)
                            _MenuRow(
                              icon: Icons.payments_outlined,
                              label: 'Mata Uang',
                              trailing: Text(
                                identity.currencyCode,
                                style: AppTheme.meta.copyWith(
                                  color: AppTheme.inkMuted,
                                ),
                              ),
                              onTap: () => _pickSoloCurrency(context, ref),
                            ),
                          _MenuRow(
                            icon: identity.isSolo
                                ? Icons.delete_forever_outlined
                                : Icons.logout,
                            label: identity.isSolo
                                ? l10n.accountDeleteAllData
                                : l10n.accountLogOut,
                            onTap: () => _logoutOrReset(context, ref, db),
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
                alignment: Alignment.center,
                decoration: BoxDecoration(
                  shape: BoxShape.circle,
                  color: AppTheme.ink,
                  border: Border.all(color: AppTheme.canvas, width: 3),
                ),
                child: const Icon(
                  Icons.store_outlined,
                  size: 72,
                  color: Colors.white,
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _SectionHeader extends StatelessWidget {
  const _SectionHeader({required this.label});

  final String label;

  @override
  Widget build(BuildContext context) {
    return Text(
      label.toUpperCase(),
      style: AppTheme.meta.copyWith(
        fontSize: 11,
        fontWeight: FontWeight.w600,
        color: AppTheme.inkMuted,
        letterSpacing: 0.8,
      ),
    );
  }
}

class _MenuRow extends StatelessWidget {
  const _MenuRow({
    required this.icon,
    required this.label,
    this.subtitle,
    this.trailing,
    this.onTap,
  });

  final IconData icon;
  final String label;
  final String? subtitle;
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
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisSize: MainAxisSize.min,
                children: [
                  Text(label, style: AppTheme.row),
                  if (subtitle != null) ...[
                    const SizedBox(height: 2),
                    Text(
                      subtitle!,
                      style: AppTheme.meta.copyWith(color: AppTheme.inkMuted),
                    ),
                  ],
                ],
              ),
            ),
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
