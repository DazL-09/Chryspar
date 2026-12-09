import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../providers/app_providers.dart';
import '../widgets/auth_ui.dart';
import 'pin_lock_screen.dart';

/// Local-only Solo UMKM onboarding: Store Name, Owner Name, and 6-digit POS PIN (ADR-0004).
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
      setState(() => _error = 'Nama toko dan nama pemilik wajib diisi.');
      return;
    }
    if (!RegExp(r'^\d{6}$').hasMatch(pin)) {
      setState(() => _error = 'PIN harus berupa tepat 6 digit angka.');
      return;
    }
    if (pin != confirmPin) {
      setState(() => _error = 'Konfirmasi PIN tidak cocok.');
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
      title: 'Setup Solo UMKM',
      subtitle: 'Semua data tersimpan lokal di perangkat Anda dan dapat di-backup ke JSON.',
      children: [
        if (_error != null) ...[
          AuthErrorBanner(message: _error!),
          const SizedBox(height: 12),
        ],
        AuthField(
          controller: _storeController,
          label: 'Nama Toko / Usaha',
          icon: Icons.storefront_outlined,
          enabled: !_loading,
        ),
        AuthField(
          controller: _ownerController,
          label: 'Nama Pemilik / Kasir',
          icon: Icons.person_outline,
          enabled: !_loading,
        ),
        AuthField(
          controller: _pinController,
          label: 'PIN POS 6-Digit',
          icon: Icons.pin_outlined,
          keyboardType: TextInputType.number,
          obscure: true,
          enabled: !_loading,
        ),
        AuthField(
          controller: _confirmPinController,
          label: 'Konfirmasi PIN 6-Digit',
          icon: Icons.lock_outline,
          keyboardType: TextInputType.number,
          obscure: true,
          enabled: !_loading,
          onSubmitted: (_) => _loading ? null : _submit(),
        ),
        const SizedBox(height: 8),
        AuthSubmitButton(
          label: 'Mulai Gunakan POS',
          loading: _loading,
          onPressed: _submit,
        ),
      ],
    );
  }
}
