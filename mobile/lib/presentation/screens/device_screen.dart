import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/auth/auth_errors.dart';
import '../../core/constants/api_constants.dart';
import '../../core/theme/app_theme.dart';
import '../providers/app_providers.dart';
import '../widgets/app_ui.dart';
import '../widgets/auth_ui.dart';
import 'pin_lock_screen.dart';

/// Owner/manager surface for this terminal: shows the bound outlet and moves the
/// device to another outlet of the company. Moving discards the previous
/// outlet's cached staff, catalogue, shifts, orders and outbox.
class DeviceScreen extends ConsumerStatefulWidget {
  const DeviceScreen({super.key});

  @override
  ConsumerState<DeviceScreen> createState() => _DeviceScreenState();
}

class _DeviceScreenState extends ConsumerState<DeviceScreen> {
  List<Map<String, dynamic>> _stores = const [];
  String? _currentStoreId;
  String? _selectedStoreId;
  String? _companyName;
  bool _loading = true;
  bool _moving = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final security = ref.read(pinSecurityProvider);
      final serverUrl = await security.getServerUrl() ?? ApiConstants.defaultBaseUrl;
      final token = await security.getDeviceToken();
      if (token == null || token.isEmpty) {
        throw const AuthFlowException('Masuk sebagai owner terlebih dahulu untuk mengelola perangkat.');
      }

      final me = await ref.read(firebaseAuthRepositoryProvider).fetchMe(serverUrl);
      final stores = (me['stores'] as List?)?.whereType<Map>().map((s) => Map<String, dynamic>.from(s)).toList() ?? [];
      final company = me['company'] is Map ? me['company'] as Map : const {};
      final current = (me['storeId'] as String?) ?? ref.read(terminalIdentityProvider).storeId;

      if (!mounted) return;
      setState(() {
        _stores = stores;
        _currentStoreId = current;
        _selectedStoreId = stores.any((s) => s['id'] == current)
            ? current
            : (stores.isNotEmpty ? stores.first['id'] as String? : null);
        _companyName = company['name'] as String?;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() => _error = authErrorMessage(e));
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _moveDevice() async {
    final storeId = _selectedStoreId;
    if (storeId == null || storeId == _currentStoreId) return;

    final target = _stores.firstWhere((s) => s['id'] == storeId, orElse: () => const {});
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Pindahkan perangkat?'),
        content: Text(
          'Data kasir, katalog, shift, transaksi dan antrean sinkronisasi outlet ini akan dihapus, '
          'lalu perangkat terikat ke "${target['name'] ?? 'outlet baru'}".',
        ),
        actions: [
          TextButton(onPressed: () => Navigator.of(ctx).pop(false), child: const Text('Batal')),
          ElevatedButton(onPressed: () => Navigator.of(ctx).pop(true), child: const Text('Pindahkan')),
        ],
      ),
    );
    if (confirmed != true || !mounted) return;

    setState(() {
      _moving = true;
      _error = null;
    });

    try {
      final dio = ref.read(dioProvider);
      final security = ref.read(pinSecurityProvider);
      final database = ref.read(databaseProvider);
      final serverUrl = await security.getServerUrl() ?? ApiConstants.defaultBaseUrl;
      final token = await security.getDeviceToken();
      if (token == null || token.isEmpty) {
        throw const AuthFlowException('Sesi owner sudah berakhir. Masuk lagi untuk memindahkan perangkat.');
      }

      final fingerprint = await security.getOrCreateDeviceFingerprint();

      // Bind first so a failed move never leaves the terminal without its old data.
      await dio.post(
        '$serverUrl${ApiConstants.devicesBind}',
        data: {
          'device_fingerprint': fingerprint,
          'device_name': 'Chryspar Mobile POS',
          'store_id': storeId,
        },
      );

      // The previous outlet's cache must not survive the move.
      await security.clearTenantData();
      await database.clearLocalSessionData();

      final staffRes = await dio.get('$serverUrl${ApiConstants.storeStaff(storeId)}');
      if (staffRes.data['success'] == true) {
        final raw = staffRes.data['data'] as List<dynamic>? ?? const [];
        await security.saveCashiers(
          raw.map((c) => Map<String, dynamic>.from(c as Map)).map((c) {
            return {
              'id': c['id'],
              'name': c['name'],
              'role': c['role'],
              'pin_hash': c['pin_hash'],
              'pin_updated_at': c['pin_updated_at'],
              'failed_attempts': c['failed_attempts'] ?? 0,
              'locked_until': c['locked_until'],
              'store_id': storeId,
              'store_name': target['name'],
              'company_name': _companyName,
            };
          }).toList(),
        );
      }

      await security.saveStoreInfo({
        'id': storeId,
        'name': target['name'],
        'company_name': _companyName,
      });
      await security.saveServerUrl(serverUrl);

      await ref.read(syncRepositoryProvider).refreshCatalogFromServer(
            token: token,
            storeId: storeId,
          );
      await ref.read(terminalIdentityProvider.notifier).refresh();

      _currentStoreId = storeId;
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Perangkat sekarang terikat ke "${target['name'] ?? storeId}".')),
      );
      Navigator.of(context).pushAndRemoveUntil(
        MaterialPageRoute(builder: (_) => const PinLockScreen()),
        (route) => false,
      );
    } catch (e) {
      if (!mounted) return;
      setState(() => _error = e is DioException ? _serverMessage(e) : authErrorMessage(e));
    } finally {
      if (mounted) setState(() => _moving = false);
    }
  }

  String _serverMessage(DioException error) {
    final data = error.response?.data;
    if (data is Map && data['message'] is String) return data['message'] as String;
    return 'Gagal memindahkan perangkat. Periksa koneksi lalu coba lagi.';
  }

  @override
  Widget build(BuildContext context) {
    final identity = ref.watch(terminalIdentityProvider);
    final canMove = _selectedStoreId != null && _selectedStoreId != _currentStoreId;

    return Scaffold(
      backgroundColor: AppTheme.canvas,
      body: SafeArea(
        child: Column(
          children: [
            ScreenHeader(title: 'Perangkat & Outlet', onBack: () => Navigator.of(context).pop()),
            Expanded(
              child: ListView(
                padding: const EdgeInsets.all(16),
                children: [
                  Container(
                    padding: const EdgeInsets.all(16),
                    decoration: AppTheme.card(),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text('Outlet aktif', style: AppTheme.meta),
                        const SizedBox(height: 4),
                        Text(identity.outletLabel, style: AppTheme.sectionTitle),
                        const SizedBox(height: 4),
                        Text(identity.companyLabel, style: AppTheme.meta),
                      ],
                    ),
                  ),
                  const SizedBox(height: 16),
                  if (_error != null) ...[
                    AuthErrorBanner(message: _error!),
                    const SizedBox(height: 12),
                  ],
                  if (_loading)
                    const Padding(
                      padding: EdgeInsets.symmetric(vertical: 32),
                      child: Center(child: CircularProgressIndicator()),
                    )
                  else if (_stores.isEmpty)
                    const EmptyState(
                      message: 'Bisnis ini belum memiliki outlet lain.',
                      icon: Icons.store_mall_directory_outlined,
                    )
                  else ...[
                    Text('Pindahkan perangkat ke outlet', style: AppTheme.sectionTitle),
                    const SizedBox(height: 8),
                    ListCard(
                      children: [
                        for (final store in _stores)
                          _OutletChoice(
                            name: store['name'] as String? ?? '-',
                            selected: store['id'] == _selectedStoreId,
                            isCurrent: store['id'] == _currentStoreId,
                            onTap: _moving ? null : () => setState(() => _selectedStoreId = store['id'] as String),
                          ),
                      ],
                    ),
                    const SizedBox(height: 16),
                    AuthSubmitButton(
                      label: 'Pindahkan Perangkat',
                      loading: _moving,
                      onPressed: canMove ? _moveDevice : null,
                    ),
                  ],
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// One selectable outlet in the move list.
class _OutletChoice extends StatelessWidget {
  const _OutletChoice({
    required this.name,
    required this.selected,
    required this.isCurrent,
    required this.onTap,
  });

  final String name;
  final bool selected;
  final bool isCurrent;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
        child: Row(
          children: [
            Icon(
              selected ? Icons.radio_button_checked : Icons.radio_button_unchecked,
              size: 20,
              color: selected ? AppTheme.ink : AppTheme.inkMuted,
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(name, style: AppTheme.row),
                  if (isCurrent) Text('Outlet saat ini', style: AppTheme.meta),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}
