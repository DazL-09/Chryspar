import 'package:firebase_core/firebase_core.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'core/security/pin_security_service.dart';
import 'core/theme/app_theme.dart';
import 'l10n/app_localizations.dart';
import 'presentation/providers/app_providers.dart';
import 'presentation/views/onboarding_view.dart';
import 'presentation/views/pair_device_view.dart';
import 'presentation/views/pin_lock_view.dart';
import 'presentation/views/pos_shell.dart';
import 'presentation/widgets/auth_ui.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  final firebaseFuture = () async {
    try {
      await Firebase.initializeApp();
    } catch (_) {}
  }();
  final pinSecurity = PinSecurityService();
  Map<String, dynamic>? cachedStoreInfo;
  String? cachedAppMode;
  String? cachedLocaleCode;
  try {
    final results = await Future.wait<Object?>([
      pinSecurity.getStoreInfo(),
      pinSecurity.getAppMode(),
      pinSecurity.getLocaleCode(),
      pinSecurity.getCashiers(),
      pinSecurity.getServerUrl(),
    ]);
    cachedStoreInfo = results[0] as Map<String, dynamic>?;
    cachedAppMode = results[1] as String?;
    cachedLocaleCode = results[2] as String?;
  } catch (_) {}
  final startupPaired =
      (cachedStoreInfo?['name'] as String?)?.isNotEmpty ?? false;
  if (!startupPaired) {
    await firebaseFuture;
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

class ChrysparMobileApp extends ConsumerStatefulWidget {
  const ChrysparMobileApp({super.key});

  @override
  ConsumerState<ChrysparMobileApp> createState() => _ChrysparMobileAppState();
}

class _ChrysparMobileAppState extends ConsumerState<ChrysparMobileApp> {
  static const MethodChannel _deepLinkChannel = MethodChannel(
    'chryspar/deep_link',
  );
  final GlobalKey<NavigatorState> _navigatorKey = GlobalKey<NavigatorState>();
  String? _pendingPairingLink;

  @override
  void initState() {
    super.initState();
    _initDeepLinks();
  }

  Future<void> _initDeepLinks() async {
    _deepLinkChannel.setMethodCallHandler((call) async {
      if (call.method == 'onDeepLink' && call.arguments is String) {
        _handleDeepLink(call.arguments as String);
      }
    });
    try {
      final initialLink = await _deepLinkChannel.invokeMethod<String>(
        'getInitialLink',
      );
      if (initialLink != null && initialLink.isNotEmpty) {
        _handleDeepLink(initialLink);
      }
    } catch (_) {}
  }

  void _handleDeepLink(String link) {
    if (extractPairingToken(link) == null) return;
    final nav = _navigatorKey.currentState;
    if (nav == null) {
      _pendingPairingLink = link;
      return;
    }
    nav.push(smoothRoute(PairDeviceView(initialPairingLink: link)));
  }

  @override
  Widget build(BuildContext context) {
    ref.watch(syncWorkerProvider);
    final locale = ref.watch(localeProvider);
    final identity = ref.watch(terminalIdentityProvider);
    final isPaired = identity.isPaired;
    if (_pendingPairingLink != null) {
      final queued = _pendingPairingLink!;
      _pendingPairingLink = null;
      WidgetsBinding.instance.addPostFrameCallback(
        (_) => _handleDeepLink(queued),
      );
    }
    return MaterialApp(
      navigatorKey: _navigatorKey,
      onGenerateTitle: (context) => AppLocalizations.of(context).appTitle,
      debugShowCheckedModeBanner: false,
      locale: locale,
      supportedLocales: AppLocalizations.supportedLocales,
      localizationsDelegates: AppLocalizations.localizationsDelegates,
      theme: AppTheme.lightTheme,
      home: identity.isTeam
          ? const PosShell()
          : isPaired
              ? const PinLockView()
              : const OnboardingView(),
    );
  }
}
