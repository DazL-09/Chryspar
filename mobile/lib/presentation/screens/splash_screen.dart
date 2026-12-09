import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/theme/app_theme.dart';
import '../providers/app_providers.dart';
import 'pin_lock_screen.dart';
import 'setup_mode_screen.dart';

/// Splash: animated GIF loading screen, then either PIN lock (configured terminal)
/// or mode selection (Solo UMKM vs Team Cashier) on first run (ADR-0004).
class SplashScreen extends ConsumerStatefulWidget {
  const SplashScreen({super.key});

  @override
  ConsumerState<SplashScreen> createState() => _SplashScreenState();
}

class _SplashScreenState extends ConsumerState<SplashScreen> {
  Timer? _timer;

  @override
  void initState() {
    super.initState();
    _timer = Timer(const Duration(milliseconds: 900), _openNextScreen);
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  void _openNextScreen() {
    if (!mounted) return;
    final paired = ref.read(terminalIdentityProvider).isPaired;
    Navigator.of(context).pushReplacement(
      MaterialPageRoute(
        builder: (_) => paired ? const PinLockScreen() : const SetupModeScreen(),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppTheme.surface,
      body: Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Image.asset(
            'assets/images/loadingScreen.gif',
            fit: BoxFit.contain,
          ),
        ),
      ),
    );
  }
}
