import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/auth/auth_errors.dart';
import '../../core/theme/app_theme.dart';
import '../providers/app_providers.dart';
import '../widgets/auth_ui.dart';
import 'email_verification_screen.dart';
import 'pair_device_screen.dart';
import 'sign_up_screen.dart';

class SignInScreen extends ConsumerStatefulWidget {
  const SignInScreen({super.key});

  @override
  ConsumerState<SignInScreen> createState() => _SignInScreenState();
}

class _SignInScreenState extends ConsumerState<SignInScreen> {
  final TextEditingController _emailController = TextEditingController();
  final TextEditingController _passwordController = TextEditingController();
  bool _loading = false;
  bool _rememberMe = false;
  String? _error;
  String? _info;

  @override
  void dispose() {
    _emailController.dispose();
    _passwordController.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    final email = _emailController.text.trim();
    final password = _passwordController.text;

    if (email.isEmpty || password.isEmpty) {
      setState(() => _error = 'Email dan password wajib diisi.');
      return;
    }
    if (!email.contains('@')) {
      setState(() => _error = 'Format email tidak valid.');
      return;
    }

    setState(() {
      _loading = true;
      _error = null;
    });

    try {
      final authRepo = ref.read(firebaseAuthRepositoryProvider);
      final user = await authRepo.signInWithEmail(email, password);
      if (user == null) {
        throw const AuthFlowException('Gagal masuk. Coba lagi.');
      }
      if (!user.emailVerified) {
        await authRepo.sendVerificationEmail();
        if (!mounted) return;
        Navigator.of(context).push(
          smoothRoute(EmailVerificationScreen(email: email)),
        );
        return;
      }
      await _finishSignIn(user);
    } catch (e) {
      if (!mounted) return;
      setState(() => _error = authErrorMessage(e));
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _submitGoogle() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final user = await ref.read(firebaseAuthRepositoryProvider).signInWithGoogle();
      if (user == null) {
        return;
      }
      await _finishSignIn(user);
    } catch (e) {
      if (!mounted) return;
      setState(() => _error = authErrorMessage(e));
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _finishSignIn(User user) async {
    if (!mounted) return;
    final resumed = await tryResumePairedDevice(context, ref);
    if (resumed || !mounted) return;
    Navigator.of(context).pushReplacement(
      smoothRoute(const PairDeviceScreen()),
    );
  }

  void _openSignUp() {
    Navigator.of(context).push(
      smoothRoute(const SignUpScreen()),
    );
  }

  Future<void> _openForgotPassword() async {
    final resetCtrl = TextEditingController(text: _emailController.text.trim());
    String? dialogError;
    bool sending = false;

    final sentEmail = await showDialog<String>(
      context: context,
      builder: (dialogCtx) => StatefulBuilder(
        builder: (dialogCtx, setDialogState) => AlertDialog(
          title: const Text('Reset Password'),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              const Text(
                'Masukkan email akun kasir Anda. Kami akan mengirim tautan reset password.',
              ),
              const SizedBox(height: 12),
              if (dialogError != null) ...[
                Text(
                  dialogError!,
                  style: AppTheme.body.copyWith(color: AppTheme.danger),
                ),
                const SizedBox(height: 8),
              ],
              TextField(
                controller: resetCtrl,
                keyboardType: TextInputType.emailAddress,
                decoration: const InputDecoration(labelText: 'Email'),
                enabled: !sending,
              ),
            ],
          ),
          actions: [
            TextButton(
              onPressed: sending ? null : () => Navigator.of(dialogCtx).pop(),
              child: const Text('Batal'),
            ),
            ElevatedButton(
              onPressed: sending
                  ? null
                  : () async {
                      final email = resetCtrl.text.trim();
                      if (email.isEmpty || !email.contains('@')) {
                        setDialogState(() => dialogError = 'Format email tidak valid.');
                        return;
                      }
                      setDialogState(() {
                        sending = true;
                        dialogError = null;
                      });
                      try {
                        await ref
                            .read(firebaseAuthRepositoryProvider)
                            .sendPasswordResetEmail(email);
                        if (dialogCtx.mounted) Navigator.of(dialogCtx).pop(email);
                      } catch (e) {
                        setDialogState(() {
                          sending = false;
                          dialogError = authErrorMessage(e);
                        });
                      }
                    },
              child: Text(sending ? 'Mengirim...' : 'Kirim Tautan'),
            ),
          ],
        ),
      ),
    );

    if (sentEmail != null && mounted) {
      setState(() {
        _error = null;
        _info = 'Tautan reset password dikirim ke $sentEmail.';
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    return AuthScaffold(
      title: 'Sign in to stay\non top of your\nstore and POS.',
      onBack: () => Navigator.of(context).pop(),
      sheetHeader: Column(
        children: [
          Text('Sign In', style: AppTheme.hero.copyWith(fontSize: 22)),
          const SizedBox(height: 4),
          Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Text(
                'Belum punya akun kasir? ',
                style: AppTheme.meta.copyWith(color: AppTheme.inkMuted),
              ),
              GestureDetector(
                onTap: _loading ? null : _openSignUp,
                child: Text(
                  'Daftar',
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
        if (_info != null) ...[
          AuthInfoBanner(message: _info!),
          const SizedBox(height: 12),
        ],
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
          autofillHints: const [AutofillHints.password],
          enabled: !_loading,
          onSubmitted: (_) => _loading ? null : _submit(),
        ),
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            InkWell(
              onTap: _loading ? null : () => setState(() => _rememberMe = !_rememberMe),
              borderRadius: BorderRadius.circular(8),
              child: Padding(
                padding: const EdgeInsets.symmetric(vertical: 8),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Icon(
                      _rememberMe ? Icons.check_circle : Icons.radio_button_unchecked,
                      size: 18,
                      color: _rememberMe ? AppTheme.ink : AppTheme.inkMuted,
                    ),
                    const SizedBox(width: 8),
                    Text(
                      'Remember Me',
                      style: AppTheme.meta.copyWith(color: AppTheme.inkMuted),
                    ),
                  ],
                ),
              ),
            ),
            TextButton(
              onPressed: _loading ? null : _openForgotPassword,
              child: Text(
                'Lupa Password?',
                style: AppTheme.label.copyWith(color: AppTheme.ink),
              ),
            ),
          ],
        ),
        const SizedBox(height: 8),
        AuthSubmitButton(label: 'Masuk', loading: _loading, onPressed: _submit),
        const SizedBox(height: 16),
        Row(
          children: [
            const Expanded(child: Divider(color: AppTheme.border)),
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 12),
              child: Text(
                'Atau lanjut dengan',
                style: AppTheme.meta.copyWith(color: AppTheme.inkMuted),
              ),
            ),
            const Expanded(child: Divider(color: AppTheme.border)),
          ],
        ),
        const SizedBox(height: 16),
        OutlinedButton.icon(
          onPressed: _loading ? null : _submitGoogle,
          style: OutlinedButton.styleFrom(
            backgroundColor: Colors.white,
            shape: const StadiumBorder(),
            minimumSize: const Size.fromHeight(52),
            side: const BorderSide(color: Color(0x66A1A1AA)),
          ),
          icon: const Icon(Icons.account_circle_outlined, size: 18, color: AppTheme.ink),
          label: Text('Google', style: AppTheme.label.copyWith(color: AppTheme.ink)),
        ),
        const SizedBox(height: 16),
        const LegalConsentNotice(),
      ],
    );
  }
}
