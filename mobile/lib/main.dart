import 'package:firebase_core/firebase_core.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'core/theme/app_theme.dart';
import 'presentation/providers/app_providers.dart';
import 'presentation/screens/pin_lock_screen.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  try {
    await Firebase.initializeApp();
  } catch (_) {
    // Allow app startup in local/offline dev environments without Firebase config files
  }
  runApp(
    const ProviderScope(
      child: ChrysparMobileApp(),
    ),
  );
}

class ChrysparMobileApp extends ConsumerWidget {
  const ChrysparMobileApp({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    // Keep connectivity-aware SyncWorker active across app lifecycle
    ref.watch(syncWorkerProvider);
    return MaterialApp(
      title: 'Chryspar Mobile POS',
      debugShowCheckedModeBanner: false,
      theme: AppTheme.lightTheme,
      home: const PinLockScreen(),
    );
  }
}
