import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/auth/auth_errors.dart';
import '../../core/constants/api_constants.dart';
import '../../core/theme/app_theme.dart';
import '../providers/app_providers.dart';
import '../widgets/app_ui.dart';
import '../widgets/auth_ui.dart';
import 'pin_lock_screen.dart';

/// Device pairing only: binds this terminal to an outlet with the owner session
/// that already signed in on [SignInScreen], then downloads staff and catalogue.
class SetupScreen extends ConsumerStatefulWidget {
  const SetupScreen({super.key});

  @override
  ConsumerState<SetupScreen> createState() => _SetupScreenState();
}

class _SetupScreenState extends ConsumerState<SetupScreen> {
  final TextEditingController _serverController = TextEditingController(text: ApiConstants.defaultBaseUrl);
  bool _isLoading = false;
  String? _errorMessage;

  @override
  void initState() {
    super.initState();
    _loadServerUrl();
  }

  @override
  void dispose() {
    _serverController.dispose();
    super.dispose();
  }

  Future<void> _loadServerUrl() async {
    final stored = await ref.read(pinSecurityProvider).getServerUrl();
    if (stored != null && stored.isNotEmpty && mounted) {
      _serverController.text = stored;
    }
  }

  Future<void> _completeStorePairing(String serverUrl, String token) async {
    final dio = ref.read(dioProvider);
    final meRes = await dio.get('$serverUrl${ApiConstants.me}');
    final meData = Map<String, dynamic>.from(meRes.data['data']);

    final stores = (meData['stores'] as List<dynamic>? ?? []);
    if (stores.isEmpty) {
      throw const AuthFlowException('Akun owner ini belum memiliki outlet.');
    }
    final storeId = meData['storeId'] as String? ?? stores.first['id'] as String;
    final store = stores.firstWhere((s) => s['id'] == storeId, orElse: () => stores.first);
    final company = meData['company'] as Map<String, dynamic>;

    final pinSecurity = ref.read(pinSecurityProvider);
    final deviceFingerprint = await pinSecurity.getOrCreateDeviceFingerprint();

    // Bind this POS terminal to (company_id, store_id) before syncing staff.
    await dio.post(
      '$serverUrl${ApiConstants.devicesBind}',
      data: {
        'device_fingerprint': deviceFingerprint,
        'device_name': 'Chryspar Mobile POS',
        'store_id': store['id'],
      },
    );

    final staffRes = await dio.get('$serverUrl${ApiConstants.storeStaff(store['id'] as String)}');

    if (staffRes.data['success'] == true) {
      final List<dynamic> cashiersRaw = staffRes.data['data'] ?? [];
      final cashiers = cashiersRaw.map((c) {
        return {
          'id': c['id'],
          'name': c['name'],
          'role': c['role'],
          'pin_hash': c['pin_hash'],
          'pin_updated_at': c['pin_updated_at'],
          'failed_attempts': c['failed_attempts'] ?? 0,
          'locked_until': c['locked_until'],
          'store_id': store['id'],
          'store_name': store['name'],
          'company_name': company['name'],
        };
      }).toList();

      await pinSecurity.saveCashiers(cashiers);
      await pinSecurity.saveDeviceToken(token);
      await pinSecurity.saveServerUrl(serverUrl);
      await pinSecurity.saveStoreInfo({
        'id': store['id'],
        'name': store['name'],
        'company_name': company['name'],
      });
      await ref.read(terminalIdentityProvider.notifier).refresh();
    }

    final syncRepo = ref.read(syncRepositoryProvider);
    await syncRepo.refreshCatalogFromServer(
      token: token,
      storeId: store['id'],
    );

    if (mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          backgroundColor: AppTheme.success,
          content: Text('Toko "${store['name']}" siap dipakai di perangkat ini.'),
        ),
      );

      Navigator.of(context).pushAndRemoveUntil(
        MaterialPageRoute(builder: (_) => const PinLockScreen()),
        (route) => false,
      );
    }
  }

  Future<void> _handlePairing() async {
    final serverUrl = _serverController.text.trim();
    if (serverUrl.isEmpty) {
      setState(() => _errorMessage = 'Server URL wajib diisi.');
      return;
    }

    setState(() {
      _isLoading = true;
      _errorMessage = null;
    });

    try {
      final token = await ref.read(pinSecurityProvider).getDeviceToken();
      if (token == null || token.isEmpty) {
        throw const AuthFlowException('Masuk sebagai owner terlebih dahulu sebelum pairing perangkat.');
      }
      await _completeStorePairing(serverUrl, token);
    } catch (e) {
      if (!mounted) return;
      setState(() => _errorMessage = 'Gagal melakukan pairing: $e');
    } finally {
      if (mounted) setState(() => _isLoading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final identity = ref.watch(terminalIdentityProvider);

    return Scaffold(
      backgroundColor: AppTheme.canvas,
      body: SafeArea(
        child: Column(
          children: [
            ScreenHeader(
              title: 'Pairing Perangkat',
              onBack: () => Navigator.of(context).pop(),
            ),
            Expanded(
              child: SingleChildScrollView(
                padding: const EdgeInsets.all(16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Container(
                      padding: const EdgeInsets.all(16),
                      decoration: AppTheme.card(),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(identity.outletLabel, style: AppTheme.sectionTitle),
                          const SizedBox(height: 4),
                          Text(
                            identity.isPaired
                                ? 'Outlet aktif di perangkat ini.'
                                : 'Perangkat ini belum terikat ke outlet mana pun.',
                            style: AppTheme.meta,
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(height: 16),
                    if (_errorMessage != null) ...[
                      AuthErrorBanner(message: _errorMessage!),
                      const SizedBox(height: 12),
                    ],
                    AuthField(
                      controller: _serverController,
                      label: 'Server URL',
                      icon: Icons.dns_outlined,
                      keyboardType: TextInputType.url,
                      enabled: !_isLoading,
                    ),
                    const SizedBox(height: 8),
                    Text(
                      'Pairing memakai sesi owner yang sedang aktif. Masuk lewat layar Masuk Owner bila belum.',
                      style: AppTheme.meta,
                    ),
                    const SizedBox(height: 16),
                    AuthSubmitButton(
                      label: 'Pairing & Unduh Data',
                      loading: _isLoading,
                      onPressed: _handlePairing,
                    ),
                  ],
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
