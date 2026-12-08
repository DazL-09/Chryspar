import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/auth/auth_errors.dart';
import '../../core/constants/api_constants.dart';
import '../../core/theme/app_theme.dart';
import '../providers/app_providers.dart';
import '../widgets/auth_ui.dart';
import 'pin_lock_screen.dart';
import 'totp_flow.dart';

/// First-run owner sign-up: account, business onboarding, then TOTP enrolment.
class SignUpScreen extends ConsumerStatefulWidget {
  const SignUpScreen({super.key});

  @override
  ConsumerState<SignUpScreen> createState() => _SignUpScreenState();
}

class _SignUpScreenState extends ConsumerState<SignUpScreen> {
  final TextEditingController _nameController = TextEditingController();
  final TextEditingController _companyController = TextEditingController();
  final TextEditingController _storeController = TextEditingController();
  final TextEditingController _emailController = TextEditingController();
  final TextEditingController _passwordController = TextEditingController();
  bool _loading = false;
  String? _error;

  @override
  void dispose() {
    _nameController.dispose();
    _companyController.dispose();
    _storeController.dispose();
    _emailController.dispose();
    _passwordController.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    final name = _nameController.text.trim();
    final companyName = _companyController.text.trim();
    final storeName = _storeController.text.trim();
    final email = _emailController.text.trim();
    final password = _passwordController.text;

    if (companyName.isEmpty || email.isEmpty || password.isEmpty) {
      setState(() => _error = 'Nama bisnis, email dan password wajib diisi.');
      return;
    }
    if (!email.contains('@')) {
      setState(() => _error = 'Format email tidak valid.');
      return;
    }
    if (password.length < 6) {
      setState(() => _error = 'Password minimal 6 karakter.');
      return;
    }

    setState(() {
      _loading = true;
      _error = null;
    });

    try {
      final authRepo = ref.read(firebaseAuthRepositoryProvider);
      final security = ref.read(pinSecurityProvider);
      final serverUrl = await security.getServerUrl() ?? ApiConstants.defaultBaseUrl;

      final user = await authRepo.signUpWithEmail(email, password);
      if (user == null) {
        throw const AuthFlowException('Pendaftaran gagal. Coba lagi.');
      }

      final onboard = await authRepo.onboardOwner(
        serverUrl: serverUrl,
        companyName: companyName,
        storeName: storeName.isEmpty ? null : storeName,
        name: name.isEmpty ? null : name,
      );
      final onboardData = onboard['data'] is Map ? onboard['data'] as Map : const {};
      final company = onboardData['company'] is Map ? onboardData['company'] as Map : const {};
      final store = onboardData['store'] is Map ? onboardData['store'] as Map : const {};

      // Refresh so the token carries the company/store claims set by onboarding.
      await user.getIdToken(true);

      if (!mounted) return;
      final verified = await completeOwnerSecondFactor(
        context: context,
        authRepo: authRepo,
        serverUrl: serverUrl,
        mfaEnabled: false,
      );
      if (!verified) {
        throw const AuthFlowException('Aktivasi TOTP dibatalkan. Masuk lagi untuk melanjutkan.');
      }

      final token = await user.getIdToken(true);
      if (token == null || token.isEmpty) {
        throw const AuthFlowException('Token sesi tidak tersedia. Coba masuk lagi.');
      }

      await security.saveDeviceToken(token);
      await security.saveServerUrl(serverUrl);
      if (store['id'] != null) {
        await security.saveStoreInfo({
          'id': store['id'],
          'name': store['name'],
          'company_name': company['name'],
        });
      }
      await ref.read(terminalIdentityProvider.notifier).refresh();

      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            user.emailVerified
                ? 'Bisnis "${company['name']}" siap dipakai.'
                : 'Bisnis "${company['name']}" siap. Tautan verifikasi email sudah dikirim.',
          ),
        ),
      );
      Navigator.of(context).pushAndRemoveUntil(
        MaterialPageRoute(builder: (_) => const PinLockScreen()),
        (route) => false,
      );
    } catch (e) {
      if (!mounted) return;
      setState(() => _error = authErrorMessage(e));
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return AuthScaffold(
      title: 'Daftar Bisnis',
      subtitle: 'Buat akun owner, daftarkan bisnis dan aktifkan TOTP MFA.',
      onBack: () => Navigator.of(context).pop(),
      children: [
        if (_error != null) ...[
          AuthErrorBanner(message: _error!),
          const SizedBox(height: 12),
        ],
        AuthField(
          controller: _nameController,
          label: 'Nama Owner',
          icon: Icons.person_outline,
          enabled: !_loading,
        ),
        AuthField(
          controller: _companyController,
          label: 'Nama Bisnis',
          icon: Icons.storefront_outlined,
          enabled: !_loading,
        ),
        AuthField(
          controller: _storeController,
          label: 'Nama Outlet (opsional)',
          icon: Icons.store_outlined,
          enabled: !_loading,
        ),
        AuthField(
          controller: _emailController,
          label: 'Email',
          icon: Icons.email_outlined,
          keyboardType: TextInputType.emailAddress,
          autofillHints: const [AutofillHints.email],
          enabled: !_loading,
        ),
        AuthField(
          controller: _passwordController,
          label: 'Password',
          icon: Icons.lock_outline,
          obscure: true,
          autofillHints: const [AutofillHints.newPassword],
          enabled: !_loading,
          onSubmitted: (_) => _loading ? null : _submit(),
        ),
        const SizedBox(height: 4),
        AuthSubmitButton(label: 'Daftar', loading: _loading, onPressed: _submit),
        const SizedBox(height: 16),
        const LegalConsentNotice(),
        const SizedBox(height: 8),
        TextButton(
          onPressed: _loading ? null : () => Navigator.of(context).pop(),
          child: Text(
            'Sudah punya akun? Masuk',
            style: AppTheme.label.copyWith(color: AppTheme.ink),
          ),
        ),
      ],
    );
  }
}
