import 'package:firebase_core/firebase_core.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'core/security/pin_security_service.dart';
import 'core/theme/app_theme.dart';
import 'presentation/providers/app_providers.dart';
import 'presentation/screens/splash_screen.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  try {
    await Firebase.initializeApp();
  } catch (_) {
    // Allow app startup in local/offline dev environments without Firebase config files
  }
  // Seed the terminal identity before the first frame so the outlet is known
  // even with nobody signed in (ADR-0003).
  final pinSecurity = PinSecurityService();
  Map<String, dynamic>? cachedStoreInfo;
  String? cachedAppMode;
  try {
    cachedStoreInfo = await pinSecurity.getStoreInfo();
    cachedAppMode = await pinSecurity.getAppMode();
  } catch (_) {
    // Secure storage unavailable in local dev: the terminal starts unconfigured.
  }

  runApp(
    ProviderScope(
      overrides: [
        pinSecurityProvider.overrideWithValue(pinSecurity),
        initialStoreInfoProvider.overrideWithValue(cachedStoreInfo),
        initialAppModeProvider.overrideWithValue(cachedAppMode),
      ],
      child: const ChrysparMobileApp(),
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
      title: 'Chryspar',
      debugShowCheckedModeBanner: false,
      theme: AppTheme.lightTheme,
      home: const SplashScreen(),
    );
  }
}
