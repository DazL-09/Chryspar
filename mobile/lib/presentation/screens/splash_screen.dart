import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/theme/app_theme.dart';
import '../providers/app_providers.dart';
import '../widgets/auth_ui.dart';
import 'onboarding_screen.dart';
import 'pin_lock_screen.dart';

/// Splash: animated GIF loading screen with smooth fade/scale entrance and crossfade exit.
class SplashScreen extends ConsumerStatefulWidget {
  const SplashScreen({super.key});

  @override
  ConsumerState<SplashScreen> createState() => _SplashScreenState();
}

class _SplashScreenState extends ConsumerState<SplashScreen>
    with SingleTickerProviderStateMixin {
  Timer? _timer;
  late final AnimationController _animController;
  late final Animation<double> _fadeAnim;
  late final Animation<double> _scaleAnim;

  @override
  void initState() {
    super.initState();
    _animController = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 600),
    );
    final curved = CurvedAnimation(
      parent: _animController,
      curve: Curves.easeOutCubic,
    );
    _fadeAnim = curved;
    _scaleAnim = Tween<double>(begin: 0.92, end: 1.0).animate(curved);
    _animController.forward();

    _timer = Timer(const Duration(milliseconds: 2200), _openNextScreen);
  }

  @override
  void dispose() {
    _timer?.cancel();
    _animController.dispose();
    super.dispose();
  }

  void _openNextScreen() {
    if (!mounted) return;
    final paired = ref.read(terminalIdentityProvider).isPaired;
    Navigator.of(context).pushReplacement(
      smoothRoute(paired ? const PinLockScreen() : const OnboardingScreen()),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppTheme.surface,
      body: Center(
        child: FadeTransition(
          opacity: _fadeAnim,
          child: ScaleTransition(
            scale: _scaleAnim,
            child: Padding(
              padding: const EdgeInsets.all(24),
              child: Image.asset(
                'assets/images/loadingScreen.gif',
                fit: BoxFit.contain,
              ),
            ),
          ),
        ),
      ),
    );
  }
}
