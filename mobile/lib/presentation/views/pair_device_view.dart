import 'dart:convert';
import 'package:dio/dio.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile_scanner/mobile_scanner.dart';
import '../../core/constants/api_constants.dart';
import '../../core/security/pin_security_service.dart';
import '../../core/theme/app_theme.dart';
import '../providers/app_providers.dart';
import '../widgets/auth_ui.dart';
import 'pin_lock_view.dart';
import 'setup_pin_view.dart';

Future<void> completePairingSession(
  BuildContext context,
  WidgetRef ref, {
  required Map<String, dynamic> data,
  required String serverUrl,
  required String fingerprint,
}) async {
  final security = ref.read(pinSecurityProvider);
  final dio = ref.read(dioProvider);
  final database = ref.read(databaseProvider);

  final deviceToken = data['device_token'] as String;
  final store = data['store'] is Map
      ? Map<String, dynamic>.from(data['store'] as Map)
      : <String, dynamic>{
          'id': data['store_id'],
          'name': data['store_name'],
        };
  final company = data['company'] is Map
      ? Map<String, dynamic>.from(data['company'] as Map)
      : <String, dynamic>{
          'id': data['company_id'],
          'name': data['company_name'],
        };
  final storeId = store['id'] as String;

  final existingStoreId = (await security.getStoreInfo())?['id'] as String?;
  final switchingStore = existingStoreId != null && existingStoreId != storeId;
  if (switchingStore) {
    await security.clearTenantData();
    await database.clearLocalSessionData();
  }
  await security.saveAppMode(PinSecurityService.modeTeam);
  await security.saveDeviceToken(deviceToken);
  await security.saveServerUrl(serverUrl);
  await security.saveStoreInfo({
    'id': storeId,
    'name': store['name'],
    'company_id': company['id'],
    'company_name': company['name'],
  });

  final staffRes = await dio.get(
    '$serverUrl${ApiConstants.storeStaff(storeId)}',
    options: Options(
      headers: {
        'Authorization': 'Bearer $deviceToken',
        'X-Device-Fingerprint': fingerprint,
      },
    ),
  );
  List<Map<String, dynamic>> syncedCashiers = [];
  if (staffRes.data['success'] == true) {
    final rawStaff = staffRes.data['data'] as List<dynamic>? ?? const [];
    syncedCashiers = rawStaff.map((c) => Map<String, dynamic>.from(c as Map)).map((c) {
      return {
        'id': c['id'],
        'name': c['name'],
        'role': c['role'],
        'avatar_url': c['avatar_url'],
        'pin_hash': c['pin_hash'],
        'pin_updated_at': c['pin_updated_at'],
        'failed_attempts': c['failed_attempts'] ?? 0,
        'cooldown_count': c['cooldown_count'] ?? 0,
        'locked_until': c['locked_until'],
        'is_banned': c['is_banned'] ?? false,
        'store_id': storeId,
        'store_name': store['name'],
        'company_name': company['name'],
      };
    }).toList();
    await security.saveCashiers(syncedCashiers);
    await ref.read(databaseProvider).syncStaffProfiles(syncedCashiers);
  }

  await ref.read(catalogRepositoryProvider).refreshCatalogFromServer(
        token: deviceToken,
        storeId: storeId,
      );
  await ref.read(historyRepositoryProvider).pullRecentHistoryAndShifts(
        token: deviceToken,
        storeId: storeId,
        deviceFingerprint: fingerprint,
      );
  await ref.read(terminalIdentityProvider.notifier).refresh();

  final needsPinSetup = data['needs_pin_setup'] == true;
  final currentUser = data['current_user'] is Map
      ? Map<String, dynamic>.from(data['current_user'] as Map)
      : null;
  final singleUnsetUser = syncedCashiers.length == 1 &&
          ((syncedCashiers.first['pin_hash'] as String?) ?? '').isEmpty
      ? syncedCashiers.first
      : null;
  final setupTarget = (needsPinSetup && currentUser != null && currentUser['id'] is String)
      ? currentUser
      : singleUnsetUser;

  if (!context.mounted) return;
  if (setupTarget != null && setupTarget['id'] is String) {
    Navigator.of(context).pushAndRemoveUntil(
      MaterialPageRoute(
        builder: (_) => SetupPinView(
          userId: setupTarget['id'] as String,
          userName: (setupTarget['name'] as String?) ?? 'Kasir',
          storeId: storeId,
          storeName: (store['name'] as String?) ?? 'Toko',
          companyName: (company['name'] as String?) ?? '',
          staffUserId: setupTarget['id']?.toString(),
        ),
      ),
      (route) => false,
    );
  } else {
    Navigator.of(context).pushAndRemoveUntil(
      MaterialPageRoute(builder: (_) => const PinLockView()),
      (route) => false,
    );
  }
}

String? extractPairingToken(String rawValue) {
  final trimmed = rawValue.trim();
  if (RegExp(r'^[A-Za-z0-9_-]{16,128}$').hasMatch(trimmed)) {
    return trimmed;
  }
  final uri = Uri.tryParse(trimmed);
  final uriCode = uri?.queryParameters['code']?.trim();
  if (uriCode != null && RegExp(r'^[A-Za-z0-9_-]{16,128}$').hasMatch(uriCode)) {
    return uriCode;
  }
  if (uri != null && uri.pathSegments.isNotEmpty) {
    final lastSegment = uri.pathSegments.last.trim();
    if (RegExp(r'^[A-Za-z0-9_-]{16,128}$').hasMatch(lastSegment)) {
      return lastSegment;
    }
  }
  try {
    final decoded = jsonDecode(trimmed);
    if (decoded is Map && decoded['code'] != null) {
      final codeStr = decoded['code'].toString().trim();
      if (RegExp(r'^[A-Za-z0-9_-]{16,128}$').hasMatch(codeStr)) {
        return codeStr;
      }
    }
  } catch (_) {
  }
  return null;
}

class PairDeviceView extends ConsumerStatefulWidget {
  final String? initialPairingLink;

  const PairDeviceView({super.key, this.initialPairingLink});

  @override
  ConsumerState<PairDeviceView> createState() => _PairDeviceViewState();
}

class _PairDeviceViewState extends ConsumerState<PairDeviceView> {
  final TextEditingController _codeController = TextEditingController();
  bool _loading = false;
  String? _error;

  bool get _isReviewerAccount {
    try {
      final email = FirebaseAuth.instance.currentUser?.email?.trim().toLowerCase();
      return email != null && email == ApiConstants.reviewerDemoEmail.toLowerCase();
    } catch (_) {
      return false;
    }
  }

  @override
  void initState() {
    super.initState();
    final initialLink = widget.initialPairingLink;
    if (initialLink != null && extractPairingToken(initialLink) != null) {
      _codeController.text = initialLink;
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted && !_loading) {
          _submitPair();
        }
      });
    } else if (_isReviewerAccount) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted && !_loading) {
          _submitDemoPair();
        }
      });
    }
  }

  @override
  void dispose() {
    _codeController.dispose();
    super.dispose();
  }

  Future<void> _openQrScanner() async {
    final scanned = await showDialog<String>(
      context: context,
      builder: (_) => _QrScannerDialog(extractCode: extractPairingToken),
    );

    if (scanned != null && mounted) {
      _codeController.text = scanned;
      await _submitPair();
    }
  }

  Future<void> _submitPair() async {
    final code = extractPairingToken(_codeController.text);
    if (code == null) {
      setState(() => _error = 'Masukkan Link Pairing yang valid dari Web CMS.');
      return;
    }

    await _executePairing(
      endpoint: ApiConstants.devicesPair,
      payloadBuilder: (_) => {'code': code},
    );
  }

  Future<void> _submitDemoPair() async {
    await _executePairing(
      endpoint: ApiConstants.devicesPairDemo,
      payloadBuilder: (fingerprint) => {'device_fingerprint': fingerprint},
    );
  }

  Future<void> _executePairing({
    required String endpoint,
    required Map<String, dynamic> Function(String fingerprint) payloadBuilder,
  }) async {
    setState(() {
      _loading = true;
      _error = null;
    });

    try {
      final security = ref.read(pinSecurityProvider);
      final dio = ref.read(dioProvider);
      final serverUrl = await security.getServerUrl() ?? ApiConstants.defaultBaseUrl;
      final fingerprint = await security.getOrCreateDeviceFingerprint();
      final pairHeaders = <String, dynamic>{
        'X-Device-Fingerprint': fingerprint,
      };
      try {
        final currentFbUser = FirebaseAuth.instance.currentUser;
        if (currentFbUser != null) {
          final fbIdToken = await currentFbUser.getIdToken();
          if (fbIdToken != null && fbIdToken.isNotEmpty) {
            pairHeaders['Authorization'] = 'Bearer $fbIdToken';
          }
        }
      } catch (_) {
      }
      final pairRes = await dio.post(
        '$serverUrl$endpoint',
        options: Options(headers: pairHeaders),
        data: {
          ...payloadBuilder(fingerprint),
          'device_name': 'POS Kasir',
        },
      );

      final data = Map<String, dynamic>.from(pairRes.data['data'] as Map);
      if (!mounted) return;
      await completePairingSession(
        context,
        ref,
        data: data,
        serverUrl: serverUrl,
        fingerprint: fingerprint,
      );
    } on DioException catch (e) {
      if (!mounted) return;
      final body = e.response?.data;
      final msg = body is Map && body['message'] is String
          ? body['message'] as String
          : 'Gagal memasangkan perangkat. Periksa kode pairing dan koneksi internet.';
      setState(() => _error = msg);
    } catch (e) {
      if (!mounted) return;
      setState(() => _error = 'Gagal memasangkan perangkat: $e');
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  bool _isReviewerDemo() {
    try {
      final reviewerEmail = ApiConstants.reviewerDemoEmail.trim().toLowerCase();
      final currentEmail = FirebaseAuth.instance.currentUser?.email?.trim().toLowerCase();
      return reviewerEmail.isNotEmpty && currentEmail == reviewerEmail;
    } catch (_) {
      return false;
    }
  }

  @override
  Widget build(BuildContext context) {
    final isReviewerDemo = _isReviewerDemo();

    return AuthScaffold(
      title: 'Pasangkan Perangkat POS',
      subtitle: 'Tempel Link Pairing atau scan QR dari Owner/Manager di Web CMS.',
      children: [
        if (_error != null) ...[
          AuthErrorBanner(message: _error!),
          const SizedBox(height: 12),
        ],
        AuthField(
          controller: _codeController,
          label: 'Link Pairing',
          icon: Icons.link_outlined,
          keyboardType: TextInputType.url,
          enabled: !_loading,
        ),
        const SizedBox(height: 16),
        AuthSubmitButton(
          label: 'Pasangkan Perangkat',
          loading: _loading,
          onPressed: _submitPair,
        ),
        if (isReviewerDemo) ...[
          const SizedBox(height: 12),
          OutlinedButton.icon(
            onPressed: _loading ? null : _submitDemoPair,
            icon: const Icon(Icons.storefront_outlined),
            label: const Text('Masuk Akun Demo Reviewer'),
            style: OutlinedButton.styleFrom(
              minimumSize: const Size.fromHeight(48),
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(AppTheme.radiusMd),
              ),
            ),
          ),
        ],
        const SizedBox(height: 12),
        OutlinedButton.icon(
          onPressed: _loading ? null : _openQrScanner,
          icon: const Icon(Icons.qr_code_scanner_outlined),
          label: const Text('Scan QR Code dari Web CMS'),
          style: OutlinedButton.styleFrom(
            minimumSize: const Size.fromHeight(48),
            shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(AppTheme.radiusMd),
            ),
          ),
        ),
        const SizedBox(height: 16),
        const LegalConsentNotice(),
      ],
    );
  }
}

class _QrScannerDialog extends StatefulWidget {
  final String? Function(String) extractCode;

  const _QrScannerDialog({required this.extractCode});

  @override
  State<_QrScannerDialog> createState() => _QrScannerDialogState();
}

class _QrScannerDialogState extends State<_QrScannerDialog> {
  final MobileScannerController _controller = MobileScannerController();
  bool _handled = false;

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Dialog(
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(AppTheme.radiusLg)),
      child: SizedBox(
        width: 320,
        height: 360,
        child: Column(
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 12, 8, 8),
              child: Row(
                children: [
                  Expanded(child: Text('Scan QR Pairing', style: AppTheme.sectionTitle)),
                  IconButton(
                    onPressed: () => Navigator.of(context).pop(),
                    icon: const Icon(Icons.close),
                  ),
                ],
              ),
            ),
            Expanded(
              child: ClipRRect(
                borderRadius: const BorderRadius.vertical(bottom: Radius.circular(AppTheme.radiusLg)),
                child: MobileScanner(
                  controller: _controller,
                  errorBuilder: (context, error, child) => Center(
                    child: Padding(
                      padding: const EdgeInsets.all(16),
                      child: Column(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Text(
                            'Kamera gagal (${error.errorCode.name}): ${error.errorDetails?.message ?? 'Periksa izin kamera.'}',
                            textAlign: TextAlign.center,
                            style: AppTheme.body.copyWith(color: AppTheme.danger),
                          ),
                          const SizedBox(height: 10),
                          OutlinedButton(
                            onPressed: () => _controller.start(),
                            child: const Text('Coba Lagi'),
                          ),
                        ],
                      ),
                    ),
                  ),
                  onDetect: (capture) {
                    if (_handled) return;
                    for (final barcode in capture.barcodes) {
                      final raw = barcode.rawValue;
                      if (raw == null) continue;
                      final parsed = widget.extractCode(raw);
                      if (parsed != null) {
                        _handled = true;
                        Navigator.of(context).pop(parsed);
                        return;
                      }
                    }
                  },
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
