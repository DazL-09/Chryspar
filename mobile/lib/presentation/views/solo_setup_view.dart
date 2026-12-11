import 'dart:convert';
import 'dart:io';
import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/l10n/l10n_ext.dart';
import '../../core/security/pin_security_service.dart';
import '../../core/theme/app_theme.dart';
import '../../services/json_backup_service.dart';
import '../providers/app_providers.dart';
import '../widgets/auth_ui.dart';
import 'pos_shell.dart';

class SoloSetupScreen extends ConsumerStatefulWidget {
  const SoloSetupScreen({super.key});

  @override
  ConsumerState<SoloSetupScreen> createState() => _SoloSetupScreenState();
}

class _SoloSetupScreenState extends ConsumerState<SoloSetupScreen> {
  final TextEditingController _storeController = TextEditingController();
  final TextEditingController _ownerController = TextEditingController();
  final TextEditingController _pinController = TextEditingController();
  final TextEditingController _confirmPinController = TextEditingController();
  bool _loading = false;
  String? _error;

  @override
  void dispose() {
    _storeController.dispose();
    _ownerController.dispose();
    _pinController.dispose();
    _confirmPinController.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    final storeName = _storeController.text.trim();
    final ownerName = _ownerController.text.trim();
    final pin = _pinController.text.trim();
    final confirmPin = _confirmPinController.text.trim();

    if (storeName.isEmpty || ownerName.isEmpty) {
      setState(() => _error = context.l10n.soloSetupRequiredError);
      return;
    }
    if (!RegExp(r'^\d{6}$').hasMatch(pin)) {
      setState(() => _error = context.l10n.soloSetupPinFormatError);
      return;
    }
    if (pin != confirmPin) {
      setState(() => _error = context.l10n.soloSetupPinMismatchError);
      return;
    }

    setState(() {
      _loading = true;
      _error = null;
    });

    try {
      final security = ref.read(pinSecurityProvider);
      await security.setupSoloStore(
        storeName: storeName,
        ownerName: ownerName,
        pin: pin,
      );
      await ref.read(terminalIdentityProvider.notifier).refresh();
      ref.read(cashierProvider.notifier).setLoggedInCashier(
            id: 'solo',
            name: ownerName,
            role: 'OWNER',
            storeId: 'solo',
            storeName: storeName,
            companyName: storeName,
          );

      if (!mounted) return;
      Navigator.of(context).pushAndRemoveUntil(
        MaterialPageRoute(builder: (_) => const PosShell()),
        (route) => false,
      );
    } catch (e) {
      if (!mounted) return;
      setState(() => _error = 'Gagal menyimpan pengaturan toko: $e');
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _restoreFromJsonFile() async {
    setState(() {
      _loading = true;
      _error = null;
    });

    try {
      final picked = await FilePicker.platform.pickFiles(
        type: FileType.custom,
        allowedExtensions: ['json'],
        withData: true,
      );
      if (picked == null || picked.files.isEmpty) {
        return;
      }

      final file = picked.files.first;
      String rawJson = '';
      if (file.bytes != null) {
        rawJson = utf8.decode(file.bytes!);
      } else if (file.path != null) {
        rawJson = await File(file.path!).readAsString();
      }
      if (rawJson.trim().isEmpty) {
        throw Exception('File JSON kosong.');
      }

      final db = ref.read(databaseProvider);
      final security = ref.read(pinSecurityProvider);
      await JsonBackupService().importFromJson(db, rawJson);
      await security.saveAppMode(PinSecurityService.modeSolo);
      await ref.read(terminalIdentityProvider.notifier).refresh();

      final storeInfo = await security.getStoreInfo();
      final cashiers = await security.getCashiers();
      final firstCashier = cashiers.isNotEmpty ? cashiers.first : null;
      ref.read(cashierProvider.notifier).setLoggedInCashier(
            id: (firstCashier?['id'] as String?) ?? 'solo',
            name: (firstCashier?['name'] as String?) ?? 'Pemilik',
            role: (firstCashier?['role'] as String?) ?? 'OWNER',
            storeId: (storeInfo?['id'] as String?) ?? 'solo',
            storeName: (storeInfo?['name'] as String?) ?? 'Toko Solo',
            companyName: (storeInfo?['company_name'] as String?) ?? 'Toko Solo',
          );

      if (!mounted) return;
      Navigator.of(context).pushAndRemoveUntil(
        MaterialPageRoute(builder: (_) => const PosShell()),
        (route) => false,
      );
    } catch (e) {
      if (!mounted) return;
      setState(() => _error = 'Gagal memulihkan file JSON: $e');
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return AuthScaffold(
      title: context.l10n.soloSetupTitle,
      subtitle: context.l10n.soloSetupSubtitle,
      children: [
        if (_error != null) ...[
          AuthErrorBanner(message: _error!),
          const SizedBox(height: 12),
        ],
        AuthField(
          controller: _storeController,
          label: context.l10n.soloSetupStoreLabel,
          icon: Icons.storefront_outlined,
          enabled: !_loading,
        ),
        AuthField(
          controller: _ownerController,
          label: context.l10n.soloSetupOwnerLabel,
          icon: Icons.person_outline,
          enabled: !_loading,
        ),
        AuthField(
          controller: _pinController,
          label: context.l10n.soloSetupPinLabel,
          icon: Icons.pin_outlined,
          keyboardType: TextInputType.number,
          obscure: true,
          enabled: !_loading,
        ),
        AuthField(
          controller: _confirmPinController,
          label: context.l10n.soloSetupConfirmPinLabel,
          icon: Icons.lock_outline,
          keyboardType: TextInputType.number,
          obscure: true,
          enabled: !_loading,
          onSubmitted: (_) => _loading ? null : _submit(),
        ),
        const SizedBox(height: 8),
        AuthSubmitButton(
          label: context.l10n.soloSetupSubmit,
          loading: _loading,
          onPressed: _submit,
        ),
        const SizedBox(height: 10),
        OutlinedButton.icon(
          onPressed: _loading ? null : _restoreFromJsonFile,
          style: OutlinedButton.styleFrom(
            backgroundColor: AppTheme.surface,
            foregroundColor: AppTheme.ink,
            minimumSize: const Size.fromHeight(48),
            side: const BorderSide(color: AppTheme.border),
            shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(AppTheme.radiusMd),
            ),
          ),
          icon: const Icon(Icons.upload_file_outlined, size: 18),
          label: const Text('Restore dari File .json'),
        ),
      ],
    );
  }
}
