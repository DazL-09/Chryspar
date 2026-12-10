import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/l10n/l10n_ext.dart';
import '../../core/theme/app_theme.dart';
import '../../core/utils/responsive.dart';
import '../../services/json_backup_service.dart';
import '../providers/app_providers.dart';
import '../widgets/auth_ui.dart';
import 'pin_lock_screen.dart';
import 'solo_setup_screen.dart';

class SoloModeEntryScreen extends ConsumerWidget {
  const SoloModeEntryScreen({super.key});

  Future<void> _restoreBackup(BuildContext context, WidgetRef ref) async {
    final restored = await showDialog<bool>(
      context: context,
      barrierDismissible: false,
      builder: (_) => _RestoreBackupDialog(ref: ref),
    );
    if (restored != true || !context.mounted) return;
    Navigator.of(context).pushAndRemoveUntil(
      smoothRoute(const PinLockScreen()),
      (route) => false,
    );
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    return Scaffold(
      backgroundColor: AppTheme.canvas,
      body: SafeArea(
        child: ResponsiveCenter(
          maxWidth: 540,
          child: Padding(
            padding: const EdgeInsets.fromLTRB(24, 16, 24, 24),
            child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              SizedBox(
                height: 48,
                child: Align(
                  alignment: Alignment.centerLeft,
                  child: IconButton(
                    onPressed: () => Navigator.of(context).pop(),
                    padding: EdgeInsets.zero,
                    constraints: const BoxConstraints(minWidth: 48, minHeight: 48),
                    tooltip: context.l10n.commonBack,
                    icon: const Icon(
                      Icons.arrow_back,
                      size: 22,
                      color: AppTheme.inkMuted,
                    ),
                  ),
                ),
              ),
              Expanded(
                child: Center(
                  child: SingleChildScrollView(
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Container(
                          width: 64,
                          height: 64,
                          decoration: BoxDecoration(
                            color: AppTheme.successSoft,
                            borderRadius: BorderRadius.circular(16),
                          ),
                          child: const Icon(
                            Icons.storefront_outlined,
                            size: 32,
                            color: AppTheme.success,
                          ),
                        ),
                        const SizedBox(height: 12),
                        Text(
                          context.l10n.soloEntryTitle,
                          textAlign: TextAlign.center,
                          style: AppTheme.hero,
                        ),
                        const SizedBox(height: 4),
                        ConstrainedBox(
                          constraints: const BoxConstraints(maxWidth: 290),
                          child: Text(
                            context.l10n.soloEntrySubtitle,
                            textAlign: TextAlign.center,
                            style: AppTheme.body.copyWith(color: AppTheme.inkMuted),
                          ),
                        ),
                        const SizedBox(height: 24),
                        Container(
                          width: double.infinity,
                          padding: const EdgeInsets.all(17),
                          decoration: BoxDecoration(
                            color: AppTheme.surface,
                            borderRadius: BorderRadius.circular(AppTheme.radiusMd),
                            border: Border.all(color: AppTheme.border),
                          ),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              _FeatureBullet(
                                text: context.l10n.soloEntryBullet1,
                              ),
                              const SizedBox(height: 12),
                              _FeatureBullet(
                                text: context.l10n.soloEntryBullet2,
                              ),
                              const SizedBox(height: 12),
                              _FeatureBullet(
                                text: context.l10n.soloEntryBullet3,
                              ),
                            ],
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              ),
              const SizedBox(height: 12),
              ElevatedButton(
                onPressed: () => Navigator.of(context).push(
                  smoothRoute(const SoloSetupScreen()),
                ),
                style: ElevatedButton.styleFrom(
                  backgroundColor: AppTheme.ink,
                  foregroundColor: Colors.white,
                  minimumSize: const Size.fromHeight(52),
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(AppTheme.radiusMd),
                  ),
                ),
                child: Text(
                  context.l10n.soloEntryStartNew,
                  style: AppTheme.label.copyWith(
                    fontSize: 14,
                    color: Colors.white,
                    letterSpacing: 0.1,
                  ),
                ),
              ),
              const SizedBox(height: 8),
              OutlinedButton.icon(
                onPressed: () => _restoreBackup(context, ref),
                style: OutlinedButton.styleFrom(
                  backgroundColor: AppTheme.surface,
                  foregroundColor: AppTheme.ink,
                  minimumSize: const Size.fromHeight(48),
                  side: const BorderSide(color: AppTheme.border),
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(AppTheme.radiusMd),
                  ),
                ),
                icon: const Icon(
                  Icons.upload_file_outlined,
                  size: 18,
                  color: AppTheme.ink,
                ),
                label: Text(
                  context.l10n.soloEntryRestore,
                  style: AppTheme.label.copyWith(
                    fontSize: 14,
                    color: AppTheme.ink,
                    letterSpacing: 0.1,
                  ),
                ),
              ),
              const SizedBox(height: 8),
              Center(
                child: TextButton(
                  onPressed: () => Navigator.of(context).pop(),
                  style: TextButton.styleFrom(
                    minimumSize: const Size(0, 48),
                    padding: const EdgeInsets.symmetric(horizontal: 12),
                  ),
                  child: Text(
                    context.l10n.soloEntrySwitchMode,
                    style: AppTheme.label.copyWith(
                      color: AppTheme.inkMuted,
                    ),
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    ),
  );
  }
}

class _FeatureBullet extends StatelessWidget {
  const _FeatureBullet({required this.text});

  final String text;

  @override
  Widget build(BuildContext context) {
    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const Padding(
          padding: EdgeInsets.only(top: 1),
          child: Icon(
            Icons.check_circle,
            size: 20,
            color: AppTheme.success,
          ),
        ),
        const SizedBox(width: 12),
        Expanded(
          child: Text(
            text,
            style: AppTheme.body,
          ),
        ),
      ],
    );
  }
}

class _RestoreBackupDialog extends StatefulWidget {
  const _RestoreBackupDialog({required this.ref});

  final WidgetRef ref;

  @override
  State<_RestoreBackupDialog> createState() => _RestoreBackupDialogState();
}

class _RestoreBackupDialogState extends State<_RestoreBackupDialog> {
  final TextEditingController _jsonController = TextEditingController();
  final TextEditingController _storeController = TextEditingController();
  final TextEditingController _ownerController = TextEditingController();
  final TextEditingController _pinController = TextEditingController();
  bool _loading = false;
  String? _error;

  @override
  void dispose() {
    _jsonController.dispose();
    _storeController.dispose();
    _ownerController.dispose();
    _pinController.dispose();
    super.dispose();
  }

  void _tryPrefillStoreInfo(String raw) {
    if (_storeController.text.trim().isNotEmpty) return;
    try {
      final decoded = jsonDecode(raw);
      if (decoded is Map<String, dynamic>) {
        final storeInfo = decoded['store_info'];
        if (storeInfo is Map<String, dynamic>) {
          final name = storeInfo['name']?.toString().trim() ?? '';
          if (name.isNotEmpty) {
            _storeController.text = name;
          }
        }
      }
    } catch (_) {}
  }

  Future<void> _submit() async {
    final rawJson = _jsonController.text.trim();
    final storeName = _storeController.text.trim();
    final ownerName = _ownerController.text.trim();
    final pin = _pinController.text.trim();

    if (rawJson.isEmpty) {
      setState(() => _error = 'Isi JSON backup wajib ditempel.');
      return;
    }
    if (storeName.isEmpty || ownerName.isEmpty) {
      setState(() => _error = 'Nama toko dan nama pemilik wajib diisi.');
      return;
    }
    if (!RegExp(r'^\d{6}$').hasMatch(pin)) {
      setState(() => _error = 'PIN harus berupa tepat 6 digit angka.');
      return;
    }

    setState(() {
      _loading = true;
      _error = null;
    });

    try {
      final db = widget.ref.read(databaseProvider);
      await JsonBackupService().importFromJson(db, rawJson);
      await widget.ref.read(pinSecurityProvider).setupSoloStore(
            storeName: storeName,
            ownerName: ownerName,
            pin: pin,
          );
      await widget.ref.read(terminalIdentityProvider.notifier).refresh();
      if (!mounted) return;
      Navigator.of(context).pop(true);
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _error = 'Gagal memulihkan data: $e';
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      title: const Text('Pulihkan Data Sebelumnya'),
      content: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            if (_error != null) ...[
              Text(
                _error!,
                style: AppTheme.meta.copyWith(color: AppTheme.danger),
              ),
              const SizedBox(height: 10),
            ],
            TextField(
              controller: _jsonController,
              maxLines: 5,
              enabled: !_loading,
              onChanged: _tryPrefillStoreInfo,
              decoration: const InputDecoration(
                labelText: 'Data JSON Backup',
                hintText: 'Tempel isi file JSON backup di sini...',
              ),
            ),
            const SizedBox(height: 10),
            TextField(
              controller: _storeController,
              enabled: !_loading,
              decoration: const InputDecoration(
                labelText: 'Nama Toko / Usaha',
              ),
            ),
            const SizedBox(height: 10),
            TextField(
              controller: _ownerController,
              enabled: !_loading,
              decoration: const InputDecoration(
                labelText: 'Nama Pemilik / Kasir',
              ),
            ),
            const SizedBox(height: 10),
            TextField(
              controller: _pinController,
              enabled: !_loading,
              keyboardType: TextInputType.number,
              obscureText: true,
              maxLength: 6,
              decoration: const InputDecoration(
                labelText: 'PIN POS 6-Digit',
                counterText: '',
              ),
            ),
          ],
        ),
      ),
      actions: [
        TextButton(
          onPressed: _loading ? null : () => Navigator.of(context).pop(false),
          child: const Text('Batal'),
        ),
        ElevatedButton(
          onPressed: _loading ? null : _submit,
          child: Text(_loading ? 'Memulihkan...' : 'Pulihkan'),
        ),
      ],
    );
  }
}
