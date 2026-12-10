import 'package:firebase_core/firebase_core.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'core/security/pin_security_service.dart';
import 'core/theme/app_theme.dart';
import 'l10n/app_localizations.dart';
import 'presentation/providers/app_providers.dart';
import 'presentation/screens/splash_screen.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  try {
    await Firebase.initializeApp();
  } catch (_) {
  }
  final pinSecurity = PinSecurityService();
  Map<String, dynamic>? cachedStoreInfo;
  String? cachedAppMode;
  String? cachedLocaleCode;
  try {
    cachedStoreInfo = await pinSecurity.getStoreInfo();
    cachedAppMode = await pinSecurity.getAppMode();
    cachedLocaleCode = await pinSecurity.getLocaleCode();
  } catch (_) {
  }

  runApp(
    ProviderScope(
      overrides: [
        pinSecurityProvider.overrideWithValue(pinSecurity),
        initialStoreInfoProvider.overrideWithValue(cachedStoreInfo),
        initialAppModeProvider.overrideWithValue(cachedAppMode),
        initialLocaleCodeProvider.overrideWithValue(cachedLocaleCode),
      ],
      child: const ChrysparMobileApp(),
    ),
  );
}

class ChrysparMobileApp extends ConsumerWidget {
  const ChrysparMobileApp({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    ref.watch(syncWorkerProvider);
    final locale = ref.watch(localeProvider);
    return MaterialApp(
      onGenerateTitle: (context) => AppLocalizations.of(context).appTitle,
      debugShowCheckedModeBanner: false,
      locale: locale,
      supportedLocales: AppLocalizations.supportedLocales,
      localizationsDelegates: AppLocalizations.localizationsDelegates,
      theme: AppTheme.lightTheme,
      home: const SplashScreen(),
    );
  }
}
