import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/constants/api_constants.dart';
import '../providers/app_providers.dart';
import '../widgets/auth_ui.dart';
import 'pin_lock_screen.dart';

/// Self-service 6-digit POS PIN setup for newly enrolled staff after pairing.
class SetupPinScreen extends ConsumerStatefulWidget {
  final String userId;
  final String userName;
  final String storeId;
  final String storeName;
  final String companyName;

  const SetupPinScreen({
    super.key,
    required this.userId,
    required this.userName,
    required this.storeId,
    required this.storeName,
    required this.companyName,
  });

  @override
  ConsumerState<SetupPinScreen> createState() => _SetupPinScreenState();
}

class _SetupPinScreenState extends ConsumerState<SetupPinScreen> {
  final TextEditingController _pinController = TextEditingController();
  final TextEditingController _confirmPinController = TextEditingController();
  bool _loading = false;
  String? _error;

  @override
  void dispose() {
    _pinController.dispose();
    _confirmPinController.dispose();
    super.dispose();
  }

  Future<void> _submitPin() async {
    final pin = _pinController.text.trim();
    final confirmPin = _confirmPinController.text.trim();

    if (!RegExp(r'^\d{6}$').hasMatch(pin)) {
      setState(() => _error = 'PIN harus berupa tepat 6 digit angka.');
      return;
    }
    if (pin != confirmPin) {
      setState(() => _error = 'Konfirmasi PIN tidak cocok.');
      return;
    }

    setState(() {
      _loading = true;
      _error = null;
    });

    try {
      final security = ref.read(pinSecurityProvider);
      final dio = ref.read(dioProvider);
      final serverUrl = await security.getServerUrl() ?? ApiConstants.defaultBaseUrl;
      final deviceToken = await security.getDeviceToken();
      final fingerprint = await security.getOrCreateDeviceFingerprint();

      if (deviceToken == null || deviceToken.isEmpty) {
        throw Exception('Token perangkat tidak ditemukan. Silakan pasangkan ulang.');
      }

      await dio.post(
        '$serverUrl${ApiConstants.setMyPin}',
        options: Options(
          headers: {
            'Authorization': 'Bearer $deviceToken',
            'X-Device-Fingerprint': fingerprint,
          },
        ),
        data: {
          'user_id': widget.userId,
          'pin': pin,
        },
      );

      final staffRes = await dio.get(
        '$serverUrl${ApiConstants.storeStaff(widget.storeId)}',
        options: Options(
          headers: {
            'Authorization': 'Bearer $deviceToken',
            'X-Device-Fingerprint': fingerprint,
          },
        ),
      );
      if (staffRes.data['success'] == true) {
        final rawStaff = staffRes.data['data'] as List<dynamic>? ?? const [];
        await security.saveCashiers(
          rawStaff.map((c) => Map<String, dynamic>.from(c as Map)).map((c) {
            return {
              'id': c['id'],
              'name': c['name'],
              'role': c['role'],
              'pin_hash': c['pin_hash'],
              'pin_updated_at': c['pin_updated_at'],
              'failed_attempts': c['failed_attempts'] ?? 0,
              'cooldown_count': c['cooldown_count'] ?? 0,
              'locked_until': c['locked_until'],
              'is_banned': c['is_banned'] ?? false,
              'store_id': widget.storeId,
              'store_name': widget.storeName,
              'company_name': widget.companyName,
            };
          }).toList(),
        );
      }

      if (!mounted) return;
      Navigator.of(context).pushAndRemoveUntil(
        MaterialPageRoute(builder: (_) => const PinLockScreen()),
        (route) => false,
      );
    } on DioException catch (e) {
      if (!mounted) return;
      final body = e.response?.data;
      final msg = body is Map && body['message'] is String
          ? body['message'] as String
          : 'Gagal menyimpan PIN. Coba lagi.';
      setState(() => _error = msg);
    } catch (e) {
      if (!mounted) return;
      setState(() => _error = 'Gagal menyimpan PIN: $e');
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return AuthScaffold(
      title: 'Buat PIN Kasir',
      subtitle: 'Halo ${widget.userName}, buat PIN 6-digit untuk membuka sesi POS di ${widget.storeName}.',
      children: [
        if (_error != null) ...[
          AuthErrorBanner(message: _error!),
          const SizedBox(height: 12),
        ],
        AuthField(
          controller: _pinController,
          label: 'PIN 6-Digit',
          icon: Icons.lock_outline,
          obscure: true,
          keyboardType: TextInputType.number,
          enabled: !_loading,
        ),
        const SizedBox(height: 12),
        AuthField(
          controller: _confirmPinController,
          label: 'Konfirmasi PIN 6-Digit',
          icon: Icons.lock_reset_outlined,
          obscure: true,
          keyboardType: TextInputType.number,
          enabled: !_loading,
          onSubmitted: (_) => _loading ? null : _submitPin(),
        ),
        const SizedBox(height: 16),
        AuthSubmitButton(
          label: 'Simpan PIN & Lanjutkan',
          loading: _loading,
          onPressed: _submitPin,
        ),
      ],
    );
  }
}
