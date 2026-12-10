import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/l10n/l10n_ext.dart';
import '../providers/app_providers.dart';
import '../widgets/auth_ui.dart';
import 'pin_lock_screen.dart';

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

      if (!mounted) return;
      Navigator.of(context).pushAndRemoveUntil(
        MaterialPageRoute(builder: (_) => const PinLockScreen()),
        (route) => false,
      );
    } catch (e) {
      if (!mounted) return;
      setState(() => _error = 'Gagal menyimpan pengaturan toko: $e');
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
      ],
    );
  }
}
