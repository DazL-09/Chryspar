import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/auth/auth_errors.dart';
import '../../core/auth/me_store_info.dart';
import '../../core/constants/api_constants.dart';
import '../../core/theme/app_theme.dart';
import '../providers/app_providers.dart';
import '../widgets/auth_ui.dart';
import 'pair_device_screen.dart';
import 'pin_lock_screen.dart';
import 'sign_up_screen.dart';
import 'totp_flow.dart';

/// Owner/manager sign-in: password, verified email and TOTP second factor.
class SignInScreen extends ConsumerStatefulWidget {
  const SignInScreen({super.key});

  @override
  ConsumerState<SignInScreen> createState() => _SignInScreenState();
}

class _SignInScreenState extends ConsumerState<SignInScreen> {
  final TextEditingController _emailController = TextEditingController();
  final TextEditingController _passwordController = TextEditingController();
  bool _loading = false;
  String? _error;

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
        throw const AuthFlowException(
          'Email belum diverifikasi. Tautan verifikasi baru sudah dikirim ke email Anda.',
        );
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

  /// Completes sign-in: routes unpaired devices to PairDeviceScreen, or verifies second factor for paired terminals.
  Future<void> _finishSignIn(User user) async {
    final isPaired = ref.read(terminalIdentityProvider).isPaired;
    if (!isPaired) {
      if (!mounted) return;
      Navigator.of(context).pushAndRemoveUntil(
        MaterialPageRoute(builder: (_) => const PairDeviceScreen()),
        (route) => false,
      );
      return;
    }

    final authRepo = ref.read(firebaseAuthRepositoryProvider);
    final security = ref.read(pinSecurityProvider);
    final serverUrl = await security.getServerUrl() ?? ApiConstants.defaultBaseUrl;

    final me = await authRepo.fetchMe(serverUrl);
    final account = me['user'] is Map ? me['user'] as Map : const {};
    final role = account['role'] as String?;
    final needsMfa = (role == 'OWNER' || role == 'MANAGER') && me['mfa_verified'] != true;

    if (needsMfa) {
      if (!mounted) return;
      final verified = await completeOwnerSecondFactor(
        context: context,
        authRepo: authRepo,
        serverUrl: serverUrl,
        mfaEnabled: account['mfa_enabled'] == true,
      );
      if (!verified) {
        throw const AuthFlowException('Verifikasi TOTP dibatalkan.');
      }
    }

    final token = await user.getIdToken(true);
    if (token == null || token.isEmpty) {
      throw const AuthFlowException('Token sesi tidak tersedia. Coba masuk lagi.');
    }

    await security.saveDeviceToken(token);
    await security.saveServerUrl(serverUrl);
    final storeInfo = storeInfoFromMe(me);
    if (storeInfo != null) {
      await security.saveStoreInfo(storeInfo);
    }
    await ref.read(terminalIdentityProvider.notifier).refresh();

    if (!mounted) return;
    Navigator.of(context).pushAndRemoveUntil(
      MaterialPageRoute(builder: (_) => const PinLockScreen()),
      (route) => false,
    );
  }

  void _openSignUp() {
    Navigator.of(context).push(
      MaterialPageRoute(builder: (_) => const SignUpScreen()),
    );
  }

  @override
  Widget build(BuildContext context) {
    return AuthScaffold(
      title: 'Masuk Akun Chryspar',
      subtitle: 'Masuk dengan email atau Google sebelum memasangkan perangkat POS.',
      children: [
        if (_error != null) ...[
          AuthErrorBanner(message: _error!),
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
        const SizedBox(height: 4),
        AuthSubmitButton(label: 'Masuk', loading: _loading, onPressed: _submit),
        const SizedBox(height: 8),
        OutlinedButton.icon(
          onPressed: _loading ? null : _submitGoogle,
          icon: const Icon(Icons.account_circle_outlined, size: 18),
          label: const Text('Masuk dengan Google'),
        ),
        const SizedBox(height: 16),
        const LegalConsentNotice(),
        const SizedBox(height: 8),
        TextButton(
          onPressed: _loading ? null : _openSignUp,
          child: Text(
            'Belum punya akun? Daftar bisnis',
            style: AppTheme.label.copyWith(color: AppTheme.ink),
          ),
        ),
      ],
    );
  }
}
