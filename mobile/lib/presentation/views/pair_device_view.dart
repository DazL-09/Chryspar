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
import '../widgets/app_ui.dart';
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

  Future<void> _openLinkPairingSheet() async {
    await showAdaptiveSheet<void>(
      context: context,
      builder: (sheetCtx) => Padding(
        padding: EdgeInsets.fromLTRB(
          24,
          16,
          24,
          24 + MediaQuery.viewInsetsOf(sheetCtx).bottom,
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(
              'Gunakan Link Pairing',
              style: AppTheme.pageTitle.copyWith(fontSize: 18),
            ),
            const SizedBox(height: 6),
            Text(
              'Tempel link atau kode pairing dari Web CMS Owner/Manager.',
              style: AppTheme.meta.copyWith(fontSize: 13),
            ),
            const SizedBox(height: 16),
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
              onPressed: () {
                Navigator.of(sheetCtx).pop();
                _submitPair();
              },
            ),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final isReviewerDemo = _isReviewerDemo();

    return Scaffold(
      backgroundColor: AppTheme.canvas,
      body: SafeArea(
        child: Column(
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(12, 8, 12, 0),
              child: Row(
                children: [
                  SizedBox(
                    width: 48,
                    height: 48,
                    child: IconButton(
                      onPressed: _loading ? null : () => Navigator.of(context).maybePop(),
                      icon: const Icon(Icons.arrow_back, color: AppTheme.ink),
                      tooltip: 'Kembali',
                    ),
                  ),
                  Expanded(
                    child: Text(
                      'Pasangkan Perangkat',
                      textAlign: TextAlign.center,
                      style: AppTheme.pageTitle.copyWith(
                        fontSize: 20,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                  ),
                  const SizedBox(width: 48),
                ],
              ),
            ),
            Expanded(
              child: Center(
                child: SingleChildScrollView(
                  padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 20),
                  child: ConstrainedBox(
                    constraints: const BoxConstraints(maxWidth: 320),
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        const SizedBox(
                          width: 304,
                          height: 144,
                          child: CustomPaint(
                            painter: _PairingBridgeIllustrationPainter(),
                          ),
                        ),
                        const SizedBox(height: 24),
                        Text(
                          'Hubungkan Perangkat POS',
                          textAlign: TextAlign.center,
                          style: AppTheme.pageTitle.copyWith(
                            fontSize: 20,
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                        const SizedBox(height: 8),
                        ConstrainedBox(
                          constraints: const BoxConstraints(maxWidth: 280),
                          child: Text(
                            'Pindai kode QR atau tempel link dari halaman Pengaturan Perangkat di Web CMS Owner/Manager.',
                            textAlign: TextAlign.center,
                            style: AppTheme.body.copyWith(
                              color: AppTheme.inkMuted,
                              fontSize: 14,
                              height: 1.43,
                            ),
                          ),
                        ),
                        const SizedBox(height: 24),
                        if (_error != null) ...[
                          AuthErrorBanner(message: _error!),
                          const SizedBox(height: 16),
                        ],
                        ElevatedButton.icon(
                          onPressed: _loading ? null : _openQrScanner,
                          icon: _loading
                              ? const SizedBox(
                                  width: 18,
                                  height: 18,
                                  child: CircularProgressIndicator(
                                    strokeWidth: 2,
                                    color: Colors.white,
                                  ),
                                )
                              : const Icon(Icons.qr_code_scanner_outlined, size: 20),
                          label: const Text('Scan QR Code'),
                          style: ElevatedButton.styleFrom(
                            backgroundColor: AppTheme.ink,
                            foregroundColor: Colors.white,
                            minimumSize: const Size.fromHeight(52),
                            shape: const StadiumBorder(),
                            textStyle: const TextStyle(
                              fontSize: 14,
                              fontWeight: FontWeight.w600,
                              letterSpacing: 0.1,
                            ),
                          ),
                        ),
                        const SizedBox(height: 12),
                        OutlinedButton.icon(
                          onPressed: _loading ? null : _openLinkPairingSheet,
                          icon: const Icon(Icons.link, size: 20),
                          label: const Text('Gunakan Link Pairing'),
                          style: OutlinedButton.styleFrom(
                            foregroundColor: AppTheme.ink,
                            minimumSize: const Size.fromHeight(48),
                            side: const BorderSide(color: Color(0xFFA1A1AA)),
                            shape: const StadiumBorder(),
                            textStyle: const TextStyle(
                              fontSize: 14,
                              fontWeight: FontWeight.w600,
                              letterSpacing: 0.1,
                            ),
                          ),
                        ),
                        if (isReviewerDemo) ...[
                          const SizedBox(height: 12),
                          OutlinedButton.icon(
                            onPressed: _loading ? null : _submitDemoPair,
                            icon: const Icon(Icons.storefront_outlined, size: 20),
                            label: const Text('Masuk Akun Demo Reviewer'),
                            style: OutlinedButton.styleFrom(
                              foregroundColor: AppTheme.ink,
                              minimumSize: const Size.fromHeight(48),
                              side: const BorderSide(color: Color(0xFFA1A1AA)),
                              shape: const StadiumBorder(),
                            ),
                          ),
                        ],
                      ],
                    ),
                  ),
                ),
              ),
            ),
            const Padding(
              padding: EdgeInsets.fromLTRB(24, 8, 24, 24),
              child: LegalConsentNotice(),
            ),
          ],
        ),
      ),
    );
  }
}

class _PairingBridgeIllustrationPainter extends CustomPainter {
  const _PairingBridgeIllustrationPainter();

  @override
  void paint(Canvas canvas, Size size) {
    final sx = size.width / 304;
    final sy = size.height / 144;
    canvas.save();
    canvas.scale(sx, sy);

    final stroke = Paint()
      ..color = AppTheme.ink
      ..style = PaintingStyle.stroke
      ..strokeWidth = 1.6
      ..strokeCap = StrokeCap.round
      ..strokeJoin = StrokeJoin.round;

    final fillLight = Paint()
      ..color = const Color(0xFFF3F4F6)
      ..style = PaintingStyle.fill;

    final fillInk = Paint()
      ..color = AppTheme.ink
      ..style = PaintingStyle.fill;

    final fillGreen = Paint()
      ..color = const Color(0xFF16A34A)
      ..style = PaintingStyle.fill;

    canvas.drawRRect(
      RRect.fromRectAndRadius(const Rect.fromLTWH(8, 24, 114, 92), const Radius.circular(10)),
      stroke,
    );
    canvas.drawLine(const Offset(8, 42), const Offset(122, 42), stroke);

    for (final dx in [18.0, 26.0, 34.0]) {
      canvas.drawCircle(Offset(dx, 33), 2, fillInk);
    }

    canvas.drawRRect(
      RRect.fromRectAndRadius(const Rect.fromLTWH(18, 52, 24, 52), const Radius.circular(4)),
      stroke,
    );
    canvas.drawRRect(
      RRect.fromRectAndRadius(const Rect.fromLTWH(48, 52, 64, 18), const Radius.circular(4)),
      stroke,
    );
    canvas.drawLine(const Offset(54, 61), const Offset(90, 61), stroke);
    canvas.drawRRect(
      RRect.fromRectAndRadius(const Rect.fromLTWH(48, 76, 29, 28), const Radius.circular(4)),
      stroke,
    );
    canvas.drawRRect(
      RRect.fromRectAndRadius(const Rect.fromLTWH(83, 76, 29, 28), const Radius.circular(4)),
      stroke,
    );

    for (double x = 128; x < 152; x += 6) {
      canvas.drawLine(Offset(x, 70), Offset(x + 3, 70), stroke);
    }
    for (double x = 196; x < 220; x += 6) {
      canvas.drawLine(Offset(x, 70), Offset(x + 3, 70), stroke);
    }

    canvas.drawCircle(const Offset(173, 70), 18, stroke);
    canvas.drawLine(const Offset(166, 66), const Offset(180, 66), stroke);
    canvas.drawLine(const Offset(176, 62), const Offset(180, 66), stroke);
    canvas.drawLine(const Offset(166, 74), const Offset(180, 74), stroke);
    canvas.drawLine(const Offset(166, 74), const Offset(170, 78), stroke);
    canvas.drawCircle(const Offset(186, 56), 4.5, fillGreen);
    canvas.drawCircle(
      const Offset(186, 56),
      4.5,
      Paint()
        ..color = AppTheme.canvas
        ..style = PaintingStyle.stroke
        ..strokeWidth = 1.5,
    );

    canvas.drawRRect(
      RRect.fromRectAndRadius(const Rect.fromLTWH(224, 16, 72, 112), const Radius.circular(12)),
      stroke,
    );
    canvas.drawLine(const Offset(252, 24), const Offset(268, 24), stroke);
    canvas.drawRRect(
      RRect.fromRectAndRadius(const Rect.fromLTWH(232, 32, 56, 82), const Radius.circular(6)),
      stroke,
    );
    canvas.drawRRect(
      RRect.fromRectAndRadius(const Rect.fromLTWH(239, 40, 42, 14), const Radius.circular(4)),
      fillLight,
    );
    canvas.drawLine(const Offset(242, 64), const Offset(278, 64), stroke);
    canvas.drawLine(const Offset(242, 72), const Offset(266, 72), stroke);
    canvas.drawRRect(
      RRect.fromRectAndRadius(const Rect.fromLTWH(239, 88, 42, 16), const Radius.circular(8)),
      fillInk,
    );

    canvas.restore();
  }

  @override
  bool shouldRepaint(covariant CustomPainter oldDelegate) => false;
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
