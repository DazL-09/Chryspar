import 'package:dio/dio.dart';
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
      final dio = Dio();

      // 1. Login Owner to obtain token and store context
      final loginRes = await dio.post(
        '$serverUrl${ApiConstants.loginOwner}',
        data: {
          'email': email,
          'password': password,
        },
      );

      final loginData = loginRes.data;
      if (loginData['success'] != true) {
        throw Exception(loginData['message'] ?? 'Login Owner gagal');
      }

      final token = loginData['data']['token'];
      final store = loginData['data']['store'];
      final company = loginData['data']['company'];

      // 2. Download store sync profile with cashiers (ADR-008)
      final profileRes = await dio.get(
        '$serverUrl${ApiConstants.storeSyncProfile}',
        queryParameters: {'store_id': store['id']},
        options: Options(headers: {'Authorization': 'Bearer $token'}),
      );

      if (profileRes.data['success'] == true) {
        final List<dynamic> cashiersRaw = profileRes.data['data']['cashiers'] ?? [];
        final cashiers = cashiersRaw.map((c) {
          return {
            'id': c['id'],
            'name': c['name'],
            'role': c['role'],
            'pin_hash': c['pin_hash'],
            'store_id': store['id'],
            'store_name': store['name'],
            'company_name': company['name'],
          };
        }).toList();

        final pinSecurity = ref.read(pinSecurityProvider);
        await pinSecurity.saveCashiers(cashiers);
        await pinSecurity.saveDeviceToken(token);
        await pinSecurity.saveStoreInfo({
          'id': store['id'],
          'name': store['name'],
          'company_name': company['name'],
        });
      }

      // 3. Download initial catalog into Drift SQLite
      final syncRepo = ref.read(syncRepositoryProvider);
      await syncRepo.refreshCatalogFromServer(
        token: token,
        storeId: store['id'],
      );

      // 4. Update Cashier Provider default store state
      ref.read(cashierProvider.notifier).setLoggedInCashier(
            id: 'setup-admin',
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
    } catch (e) {
      setState(() {
        _errorMessage = 'Gagal melakukan pairing: $e';
      });
    } finally {
      if (mounted) setState(() => _isLoading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('Pairing Toko & Perangkat'),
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
                    'Login sekali menggunakan akun Owner untuk mengunduh kredensial staf dan master katalog.',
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
                      labelText: 'Email Owner',
                      prefixIcon: const Icon(Icons.email_outlined),
                      border: OutlineInputBorder(borderRadius: BorderRadius.circular(10)),
                    ),
                  ),
                  const SizedBox(height: 16),

                  TextField(
                    controller: _passwordController,
                    obscureText: true,
                    decoration: InputDecoration(
                      labelText: 'Password Owner',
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
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
