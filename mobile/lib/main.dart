import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'core/theme/app_theme.dart';
import 'presentation/screens/pin_lock_screen.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  runApp(
    const ProviderScope(
      child: ChrysparMobileApp(),
    ),
  );
}

class ChrysparMobileApp extends StatelessWidget {
  const ChrysparMobileApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'Chryspar Mobile POS',
      debugShowCheckedModeBanner: false,
      theme: AppTheme.lightTheme,
      home: const PinLockScreen(),
    );
  }
}
