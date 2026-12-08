import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/theme/app_theme.dart';
import '../providers/app_providers.dart';
import 'pin_lock_screen.dart';
import 'pair_device_screen.dart';

/// Splash: brand lockup card, then either PIN lock (paired terminal) or the
/// owner sign-in/sign-up screens on first run (ADR-0003).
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
        builder: (_) => paired ? const PinLockScreen() : const PairDeviceScreen(),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppTheme.surface,
      body: Center(
        child: Container(
          width: 320,
          height: 181,
          decoration: AppTheme.card(radius: AppTheme.radiusLg),
          alignment: Alignment.center,
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Text('Chryspar', style: AppTheme.hero),
              const SizedBox(height: 4),
              Text('POS', style: AppTheme.label.copyWith(color: AppTheme.inkMuted)),
            ],
          ),
        ),
      ),
    );
  }
}
