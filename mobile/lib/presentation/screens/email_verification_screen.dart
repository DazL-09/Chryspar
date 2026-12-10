import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/auth/auth_errors.dart';
import '../../core/theme/app_theme.dart';
import '../providers/app_providers.dart';
import '../widgets/auth_ui.dart';
import 'pair_device_screen.dart';

/// Dedicated screen after sending Firebase verification email, with resend cooldown and status check.
class EmailVerificationScreen extends ConsumerStatefulWidget {
  final String email;

  const EmailVerificationScreen({super.key, required this.email});

  @override
  ConsumerState<EmailVerificationScreen> createState() =>
      _EmailVerificationScreenState();
}

class _EmailVerificationScreenState
    extends ConsumerState<EmailVerificationScreen> {
  static const int _resendCooldownSeconds = 30;

  bool _checking = false;
  bool _resending = false;
  int _cooldown = 0;
  Timer? _timer;
  String? _error;
  String? _info;

  @override
  void initState() {
    super.initState();
    _startCooldown();
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  void _startCooldown() {
    _timer?.cancel();
    setState(() => _cooldown = _resendCooldownSeconds);
    _timer = Timer.periodic(const Duration(seconds: 1), (timer) {
      if (!mounted) {
        timer.cancel();
        return;
      }
      if (_cooldown <= 1) {
        timer.cancel();
        setState(() => _cooldown = 0);
      } else {
        setState(() => _cooldown -= 1);
      }
    });
  }

  Future<void> _checkVerified() async {
    setState(() {
      _checking = true;
      _error = null;
      _info = null;
    });

    try {
      final verified = await ref
          .read(firebaseAuthRepositoryProvider)
          .reloadAndCheckEmailVerified();
      if (!mounted) return;
      if (verified) {
        final resumed = await tryResumePairedDevice(context, ref);
        if (resumed || !mounted) return;
        Navigator.of(context).pushReplacement(
          smoothRoute(const PairDeviceScreen()),
        );
      } else {
        setState(
          () => _error =
              'Email belum terverifikasi. Klik tautan di kotak masuk atau folder spam Anda.',
        );
      }
    } catch (e) {
      if (!mounted) return;
      setState(() => _error = authErrorMessage(e));
    } finally {
      if (mounted) setState(() => _checking = false);
    }
  }

  Future<void> _resendEmail() async {
    setState(() {
      _resending = true;
      _error = null;
      _info = null;
    });

    try {
      await ref.read(firebaseAuthRepositoryProvider).sendVerificationEmail();
      if (!mounted) return;
      _startCooldown();
      setState(
        () => _info = 'Tautan verifikasi baru sudah dikirim ke ${widget.email}.',
      );
    } catch (e) {
      if (!mounted) return;
      setState(() => _error = authErrorMessage(e));
    } finally {
      if (mounted) setState(() => _resending = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final busy = _checking || _resending;
    return AuthScaffold(
      title: 'Verifikasi Email',
      subtitle:
          'Kami mengirim tautan verifikasi ke ${widget.email}. Klik tautan tersebut lalu tekan tombol di bawah.',
      onBack: () => Navigator.of(context).pop(),
      children: [
        Container(
          padding: const EdgeInsets.all(16),
          decoration: AppTheme.card(),
          child: Row(
            children: [
              Container(
                width: 44,
                height: 44,
                decoration: BoxDecoration(
                  color: AppTheme.canvas,
                  borderRadius: BorderRadius.circular(AppTheme.radiusMd),
                ),
                child: const Icon(
                  Icons.mark_email_unread_outlined,
                  color: AppTheme.ink,
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text('Cek Kotak Masuk Anda', style: AppTheme.sectionTitle),
                    const SizedBox(height: 2),
                    Text(
                      widget.email,
                      style: AppTheme.meta,
                      overflow: TextOverflow.ellipsis,
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
        const SizedBox(height: 16),
        if (_error != null) ...[
          AuthErrorBanner(message: _error!),
          const SizedBox(height: 12),
        ],
        if (_info != null) ...[
          AuthInfoBanner(message: _info!),
          const SizedBox(height: 12),
        ],
        AuthSubmitButton(
          label: 'Saya Sudah Verifikasi',
          loading: _checking,
          onPressed: _checkVerified,
        ),
        const SizedBox(height: 10),
        OutlinedButton.icon(
          onPressed: (busy || _cooldown > 0) ? null : _resendEmail,
          icon: const Icon(Icons.refresh, size: 18),
          label: Text(
            _cooldown > 0
                ? 'Kirim Ulang Email (${_cooldown}d)'
                : 'Kirim Ulang Email Verifikasi',
          ),
        ),
      ],
    );
  }
}
