import 'package:dio/dio.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/constants/api_constants.dart';
import '../../core/theme/app_theme.dart';
import '../providers/app_providers.dart';
import 'pin_lock_screen.dart';

class SetupScreen extends ConsumerStatefulWidget {
  const SetupScreen({super.key});

  @override
  ConsumerState<SetupScreen> createState() => _SetupScreenState();
}

class _SetupScreenState extends ConsumerState<SetupScreen> {
  final TextEditingController _serverController = TextEditingController(text: ApiConstants.defaultBaseUrl);
  final TextEditingController _emailController = TextEditingController();
  final TextEditingController _passwordController = TextEditingController();
  bool _isLoading = false;
  String? _errorMessage;

  @override
  void dispose() {
    _serverController.dispose();
    _emailController.dispose();
    _passwordController.dispose();
    super.dispose();
  }

  Future<bool> _ensureMfaVerified(String serverUrl, Map<String, dynamic> meData) async {
    final user = meData['user'] as Map<String, dynamic>?;
    final role = user?['role'] as String?;
    final mfaVerified = meData['mfa_verified'] == true;
    final mfaEnabled = user?['mfa_enabled'] == true;

    if ((role != 'OWNER' && role != 'MANAGER') || mfaVerified) {
      return true;
    }

    final authRepo = ref.read(firebaseAuthRepositoryProvider);
    String? secret;
    if (!mfaEnabled) {
      final setupData = await authRepo.setupTotpMfa(serverUrl);
      secret = setupData['secret'] as String?;
    }

    if (!mounted) return false;
    final codeController = TextEditingController();
    final verified = await showDialog<bool>(
      context: context,
      barrierDismissible: false,
      builder: (ctx) {
        String? dialogError;
        bool submitting = false;
        return StatefulBuilder(
          builder: (ctx, setDialogState) {
            return AlertDialog(
              title: const Text('Verifikasi TOTP MFA'),
              content: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text('Role Owner/Manager wajib verifikasi 6-digit TOTP MFA.'),
                  if (secret != null) ...[
                    const SizedBox(height: 10),
                    Text('Secret: $secret', style: const TextStyle(fontFamily: 'monospace', fontSize: 12)),
                  ],
                  const SizedBox(height: 12),
                  TextField(
                    controller: codeController,
                    keyboardType: TextInputType.number,
                    maxLength: 6,
                    decoration: const InputDecoration(labelText: 'Kode TOTP 6-digit'),
                  ),
                  if (dialogError != null)
                    Text(dialogError!, style: const TextStyle(color: Colors.red, fontSize: 12)),
                ],
              ),
              actions: [
                TextButton(
                  onPressed: submitting ? null : () => Navigator.of(ctx).pop(false),
                  child: const Text('Batal'),
                ),
                ElevatedButton(
                  onPressed: submitting
                      ? null
                      : () async {
                          setDialogState(() {
                            submitting = true;
                            dialogError = null;
                          });
                          try {
                            await authRepo.verifyTotpMfa(serverUrl, codeController.text);
                            if (ctx.mounted) Navigator.of(ctx).pop(true);
                          } catch (_) {
                            setDialogState(() {
                              submitting = false;
                              dialogError = 'Kode TOTP tidak valid.';
                            });
                          }
                        },
                  child: const Text('Verifikasi'),
                ),
              ],
            );
          },
        );
      },
    );
    codeController.dispose();
    return verified == true;
  }

  Future<void> _completeStorePairing(String serverUrl, String token) async {
    final dio = ref.read(dioProvider);
    final meRes = await dio.get('$serverUrl${ApiConstants.me}');
    final meData = Map<String, dynamic>.from(meRes.data['data']);

    final mfaOk = await _ensureMfaVerified(serverUrl, meData);
    if (!mfaOk) {
      throw Exception('Verifikasi TOTP MFA dibatalkan.');
    }

    final stores = (meData['stores'] as List<dynamic>? ?? []);
    final storeId = meData['storeId'] as String? ?? (stores.isNotEmpty ? stores.first['id'] as String : '');
    final store = stores.firstWhere((s) => s['id'] == storeId, orElse: () => stores.first);
    final company = meData['company'] as Map<String, dynamic>;

    // Drop the previous tenant's caches before a different business is bound
    await ref.read(terminalPairingProvider).discardPreviousTenant(
          storeId: store['id'] as String,
          companyName: company['name'] as String,
        );

    final pinSecurity = ref.read(pinSecurityProvider);
    final deviceFingerprint = await pinSecurity.getOrCreateDeviceFingerprint();

    // Bind POS Device to (company_id, store_id) before syncing store staff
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

    ref.read(cashierProvider.notifier).setLoggedInCashier(
          id: 'setup-owner',
          name: 'Kasir',
          role: 'CASHIER',
          storeId: store['id'],
          storeName: store['name'],
          companyName: company['name'],
          token: token,
        );

    if (mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          backgroundColor: AppTheme.primaryEmerald,
          content: Text('Toko "${store['name']}" berhasil dipairing! Katalog & staf offline siap.'),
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
    final email = _emailController.text.trim();
    final password = _passwordController.text;

    if (email.isEmpty || password.isEmpty) {
      setState(() => _errorMessage = 'Email dan Password Owner wajib diisi.');
      return;
    }

    setState(() {
      _isLoading = true;
      _errorMessage = null;
    });

    try {
      final dio = ref.read(dioProvider);
      final pinSecurity = ref.read(pinSecurityProvider);
      String? token;

      try {
        final fbUser = await ref.read(firebaseAuthRepositoryProvider).signInWithEmail(email, password);
        token = await fbUser?.getIdToken(true);
      } on FirebaseAuthException {
        rethrow;
      } catch (_) {
        // Fallback to backend login when Firebase client config is unavailable in local dev
        final loginRes = await dio.post(
          '$serverUrl${ApiConstants.loginOwner}',
          data: {'email': email, 'password': password},
        );
        if (loginRes.data['success'] != true) {
          throw Exception(loginRes.data['message'] ?? 'Kredensial tidak valid');
        }
        token = loginRes.data['data']['token'] as String;
        await pinSecurity.saveDeviceToken(token);
      }

      if (token == null || token.isEmpty) {
        throw Exception('Kredensial tidak valid');
      }

      await _completeStorePairing(serverUrl, token);
    } catch (e) {
      setState(() {
        _errorMessage = 'Gagal melakukan pairing: $e';
      });
    } finally {
      if (mounted) setState(() => _isLoading = false);
    }
  }

  Future<void> _handleGooglePairing() async {
    final serverUrl = _serverController.text.trim();
    setState(() {
      _isLoading = true;
      _errorMessage = null;
    });

    try {
      final fbUser = await ref.read(firebaseAuthRepositoryProvider).signInWithGoogle();
      if (fbUser == null) {
        if (mounted) setState(() => _isLoading = false);
        return;
      }
      final token = await fbUser.getIdToken(true);
      if (token == null || token.isEmpty) {
        throw Exception('Token Firebase Google tidak tersedia.');
      }
      await _completeStorePairing(serverUrl, token);
    } catch (e) {
      setState(() {
        _errorMessage = 'Gagal masuk dengan Google: $e';
      });
    } finally {
      if (mounted) setState(() => _isLoading = false);
    }
  }

  Future<void> _handleLogoutCleanup() async {
    await ref.read(firebaseAuthRepositoryProvider).logout(serverUrl: _serverController.text.trim());
    ref.read(cashierProvider.notifier).logout();
    if (mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Sesi, token, dan cache lokal dibersihkan.')),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('Pairing Toko & Perangkat'),
        actions: [
          IconButton(
            onPressed: _isLoading ? null : _handleLogoutCleanup,
            icon: const Icon(Icons.logout),
            tooltip: 'Logout & Bersihkan Cache',
          ),
        ],
      ),
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(24),
            child: Container(
              constraints: const BoxConstraints(maxWidth: 420),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  const Icon(Icons.storefront, size: 60, color: AppTheme.primaryEmerald),
                  const SizedBox(height: 16),
                  const Text(
                    'Inisialisasi Toko Kasir',
                    textAlign: TextAlign.center,
                    style: TextStyle(fontSize: 22, fontWeight: FontWeight.bold, color: AppTheme.slateDark),
                  ),
                  const SizedBox(height: 8),
                  const Text(
                    'Login sekali menggunakan akun Owner/Manager (Firebase + TOTP MFA) untuk mengunduh staf dan master katalog.',
                    textAlign: TextAlign.center,
                    style: TextStyle(fontSize: 13, color: AppTheme.slateMuted),
                  ),
                  const SizedBox(height: 24),

                  if (_errorMessage != null) ...[
                    Container(
                      padding: const EdgeInsets.all(12),
                      decoration: BoxDecoration(
                        color: Colors.red.shade50,
                        borderRadius: BorderRadius.circular(8),
                        border: Border.all(color: Colors.red.shade200),
                      ),
                      child: Text(_errorMessage!, style: const TextStyle(color: Colors.red, fontSize: 13)),
                    ),
                    const SizedBox(height: 16),
                  ],

                  TextField(
                    controller: _serverController,
                    decoration: InputDecoration(
                      labelText: 'Server URL',
                      prefixIcon: const Icon(Icons.dns_outlined),
                      border: OutlineInputBorder(borderRadius: BorderRadius.circular(10)),
                    ),
                  ),
                  const SizedBox(height: 16),

                  TextField(
                    controller: _emailController,
                    keyboardType: TextInputType.emailAddress,
                    decoration: InputDecoration(
                      labelText: 'Email Owner / Manager',
                      prefixIcon: const Icon(Icons.email_outlined),
                      border: OutlineInputBorder(borderRadius: BorderRadius.circular(10)),
                    ),
                  ),
                  const SizedBox(height: 16),

                  TextField(
                    controller: _passwordController,
                    obscureText: true,
                    decoration: InputDecoration(
                      labelText: 'Password',
                      prefixIcon: const Icon(Icons.lock_outline),
                      border: OutlineInputBorder(borderRadius: BorderRadius.circular(10)),
                    ),
                  ),
                  const SizedBox(height: 24),

                  ElevatedButton(
                    onPressed: _isLoading ? null : _handlePairing,
                    child: _isLoading
                        ? const SizedBox(
                            width: 20,
                            height: 20,
                            child: CircularProgressIndicator(color: Colors.white, strokeWidth: 2),
                          )
                        : const Text('Pairing & Unduh Data'),
                  ),
                  const SizedBox(height: 12),

                  OutlinedButton.icon(
                    onPressed: _isLoading ? null : _handleGooglePairing,
                    icon: const Icon(Icons.account_circle_outlined),
                    label: const Text('Masuk dengan Google (Native)'),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
