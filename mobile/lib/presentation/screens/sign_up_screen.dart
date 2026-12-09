import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/auth/auth_errors.dart';
import '../../core/theme/app_theme.dart';
import '../providers/app_providers.dart';
import '../widgets/auth_ui.dart';
import 'email_verification_screen.dart';

/// Cashier-only sign-up: Name, Email, Password + Firebase email verification link (ADR-0004).
class SignUpScreen extends ConsumerStatefulWidget {
  const SignUpScreen({super.key});

  @override
  ConsumerState<SignUpScreen> createState() => _SignUpScreenState();
}

class _SignUpScreenState extends ConsumerState<SignUpScreen> {
  final TextEditingController _nameController = TextEditingController();
  final TextEditingController _emailController = TextEditingController();
  final TextEditingController _passwordController = TextEditingController();
  final TextEditingController _confirmPasswordController = TextEditingController();
  bool _loading = false;
  String? _error;

  @override
  void dispose() {
    _nameController.dispose();
    _emailController.dispose();
    _passwordController.dispose();
    _confirmPasswordController.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    final name = _nameController.text.trim();
    final email = _emailController.text.trim();
    final password = _passwordController.text;
    final confirmPassword = _confirmPasswordController.text;

    if (name.isEmpty || email.isEmpty || password.isEmpty) {
      setState(() => _error = 'Nama kasir, email dan password wajib diisi.');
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
    if (password != confirmPassword) {
      setState(() => _error = 'Konfirmasi password tidak cocok.');
      return;
    }

    setState(() {
      _loading = true;
      _error = null;
    });

    try {
      final authRepo = ref.read(firebaseAuthRepositoryProvider);
      final user = await authRepo.signUpWithEmail(email, password, name: name);
      if (user == null) {
        throw const AuthFlowException('Pendaftaran gagal. Coba lagi.');
      }

      if (!mounted) return;
      Navigator.of(context).pushReplacement(
        smoothRoute(EmailVerificationScreen(email: email)),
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
      title: 'Create Your\nAccount and\nSimplify Your Store.',
      onBack: () => Navigator.of(context).pop(),
      sheetHeader: Column(
        children: [
          Text('Sign Up', style: AppTheme.hero.copyWith(fontSize: 22)),
          const SizedBox(height: 4),
          Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Text(
                'Sudah punya akun kasir? ',
                style: AppTheme.meta.copyWith(color: AppTheme.inkMuted),
              ),
              GestureDetector(
                onTap: _loading ? null : () => Navigator.of(context).pop(),
                child: Text(
                  'Masuk',
                  style: AppTheme.label.copyWith(
                    color: AppTheme.ink,
                    decoration: TextDecoration.underline,
                  ),
                ),
              ),
            ],
          ),
        ],
      ),
      children: [
        if (_error != null) ...[
          AuthErrorBanner(message: _error!),
          const SizedBox(height: 12),
        ],
        AuthField(
          controller: _nameController,
          label: 'Nama Kasir',
          icon: Icons.person_outline,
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
        ),
        AuthField(
          controller: _confirmPasswordController,
          label: 'Konfirmasi Password',
          icon: Icons.lock_outline,
          obscure: true,
          autofillHints: const [AutofillHints.newPassword],
          enabled: !_loading,
          onSubmitted: (_) => _loading ? null : _submit(),
        ),
        const SizedBox(height: 8),
        AuthSubmitButton(
          label: 'Daftar Kasir',
          loading: _loading,
          onPressed: _submit,
        ),
        const SizedBox(height: 16),
        const LegalConsentNotice(),
      ],
    );
  }
}
