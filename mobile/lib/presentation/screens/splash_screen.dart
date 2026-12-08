import 'dart:async';
import 'package:flutter/material.dart';
import '../../core/theme/app_theme.dart';
import 'pin_lock_screen.dart';

/// Splash: brand lockup card from the Figma frame, then the PIN screen.
/// shortcut: Figma's brand-mark image asset is empty, wordmark stands in until a real logo is exported.
class SplashScreen extends StatefulWidget {
  const SplashScreen({super.key});

  @override
  State<SplashScreen> createState() => _SplashScreenState();
}

class _SplashScreenState extends State<SplashScreen> {
  Timer? _timer;

  @override
  void initState() {
    super.initState();
    _timer = Timer(const Duration(milliseconds: 900), () {
      if (!mounted) return;
      Navigator.of(context).pushReplacement(
        MaterialPageRoute(builder: (_) => const PinLockScreen()),
      );
    });
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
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
