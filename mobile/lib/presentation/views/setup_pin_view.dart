import 'dart:async';

import 'package:dio/dio.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/constants/api_constants.dart';
import '../../core/l10n/l10n_ext.dart';
import '../../core/theme/app_theme.dart';
import '../providers/app_providers.dart';
import '../widgets/auth_ui.dart';
import 'pin_lock_view.dart';
import 'pos_shell.dart';

class SetupPinView extends ConsumerStatefulWidget {
  final String userId;
  final String userName;
  final String storeId;
  final String storeName;
  final String companyName;
  final String? staffUserId;

  const SetupPinView({
    super.key,
    required this.userId,
    required this.userName,
    required this.storeId,
    required this.storeName,
    required this.companyName,
    this.staffUserId,
  });

  @override
  ConsumerState<SetupPinView> createState() => _SetupPinViewState();
}

class _SetupPinViewState extends ConsumerState<SetupPinView> {
  final TextEditingController _pinController = TextEditingController();
  final TextEditingController _confirmPinController = TextEditingController();
  final FocusNode _pinFocus = FocusNode();
  final FocusNode _confirmPinFocus = FocusNode();
  bool _showPin = false;
  bool _loading = false;
  String? _error;

  @override
  void dispose() {
    _pinController.dispose();
    _confirmPinController.dispose();
    _pinFocus.dispose();
    _confirmPinFocus.dispose();
    super.dispose();
  }

  void _submit() {
    final pin = _pinController.text.trim();
    final confirmPin = _confirmPinController.text.trim();
    if (!RegExp(r'^\d{6}$').hasMatch(pin)) {
      setState(() => _error = context.l10n.soloSetupPinFormatError);
      return;
    }
    if (pin != confirmPin) {
      setState(() {
        _confirmPinController.clear();
        _error = context.l10n.soloSetupPinMismatchError;
      });
      return;
    }
    _submitPin(pin);
  }

  Future<void> _submitPin(String pin) async {
    setState(() {
      _loading = true;
      _error = null;
    });

    try {
      final security = ref.read(pinSecurityProvider);
      final dio = ref.read(dioProvider);
      final serverUrl =
          await security.getServerUrl() ?? ApiConstants.defaultBaseUrl;
      final deviceToken = await security.getDeviceToken();
      final fingerprint = await security.getOrCreateDeviceFingerprint();

      if (deviceToken == null || deviceToken.isEmpty) {
        throw Exception(
          'Token perangkat tidak ditemukan. Silakan pasangkan ulang.',
        );
      }

      bool hasFirebaseUser = false;
      try {
        hasFirebaseUser = FirebaseAuth.instance.currentUser != null;
      } catch (_) {}
      final isStaffSetup =
          widget.staffUserId != null &&
          (deviceToken.startsWith('chrdev_') || !hasFirebaseUser);

      await dio.post(
        isStaffSetup
            ? '$serverUrl${ApiConstants.devicesSetupStaffPin}'
            : '$serverUrl${ApiConstants.setMyPin}',
        options: Options(
          headers: {
            'Authorization': 'Bearer $deviceToken',
            'X-Device-Fingerprint': fingerprint,
          },
        ),
        data: {
          'user_id': isStaffSetup ? widget.staffUserId : widget.userId,
          'pin': pin,
        },
      );

      final targetUserId = isStaffSetup ? widget.staffUserId : widget.userId;
      final localCashiers = await security.getCashiers();
      final localHash = await security.hashPinAsync(pin);
      final patched = localCashiers.map((c) {
        if (c['id'] != targetUserId) return c;
        return {
          ...c,
          'pin_hash': localHash,
          'pin_updated_at': DateTime.now().toUtc().toIso8601String(),
          'failed_attempts': 0,
          'cooldown_count': 0,
          'locked_until': null,
          'is_banned': false,
        };
      }).toList();
      if (patched.any((c) => c['id'] == targetUserId)) {
        await security.saveCashiers(patched);
        unawaited(() async {
          try {
            await ref.read(databaseProvider).syncStaffProfiles(patched);
          } catch (_) {}
        }());
      }
      if (!isStaffSetup) {
        final current = patched
            .where((c) => c['id'] == widget.userId)
            .firstOrNull;
        ref
            .read(cashierProvider.notifier)
            .setLoggedInCashier(
              id: widget.userId,
              name: (current?['name'] as String?) ?? widget.userName,
              role: (current?['role'] as String?) ?? 'CASHIER',
              storeId: widget.storeId,
              storeName: widget.storeName,
              companyName: widget.companyName,
              token: deviceToken,
            );
      }

      await ref.read(terminalIdentityProvider.notifier).refresh();
      if (!mounted) return;
      Navigator.of(context).pushAndRemoveUntil(
        smoothRoute(isStaffSetup ? const PinLockView() : const PosShell()),
        (route) => false,
      );
    } on DioException catch (e) {
      if (!mounted) return;
      final body = e.response?.data;
      final msg = body is Map && body['message'] is String
          ? body['message'] as String
          : 'Gagal menyimpan PIN. Coba lagi.';
      setState(() {
        _pinController.clear();
        _confirmPinController.clear();
        _error = msg;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _pinController.clear();
        _confirmPinController.clear();
        _error = 'Gagal menyimpan PIN: $e';
      });
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppTheme.canvas,
      body: SafeArea(
        child: Column(
          children: [
            StepBackBar(
              padding: const EdgeInsets.fromLTRB(12, 8, 20, 0),
              stepLabel: '2 / 2',
              onBack: _loading ? null : () => Navigator.of(context).maybePop(),
            ),
            Expanded(
              child: SingleChildScrollView(
                padding: const EdgeInsets.fromLTRB(24, 24, 24, 16),
                child: Center(
                  child: ConstrainedBox(
                    constraints: const BoxConstraints(maxWidth: 420),
                    child: _buildPinStep(context),
                  ),
                ),
              ),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(24, 8, 24, 20),
              child: Center(
                child: ConstrainedBox(
                  constraints: const BoxConstraints(maxWidth: 420),
                  child: PillActionButton(
                    label: 'Simpan PIN',
                    trailingIcon: Icons.check,
                    loading: _loading,
                    onPressed: _loading ? null : _submit,
                  ),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildPinStep(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.center,
      children: [
        Container(
          width: 48,
          height: 48,
          decoration: const BoxDecoration(
            color: Color(0xFFF4F4F5),
            shape: BoxShape.circle,
          ),
          child: const Icon(Icons.lock_outline, color: AppTheme.ink, size: 22),
        ),
        const SizedBox(height: 16),
        Text(
          'Buat PIN Kasir',
          textAlign: TextAlign.center,
          style: AppTheme.pageTitle.copyWith(
            fontSize: 22,
            fontWeight: FontWeight.w700,
          ),
        ),
        const SizedBox(height: 8),
        ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 290),
          child: Text(
            'Halo ${widget.userName}, buat PIN 6 angka untuk membuka POS.',
            textAlign: TextAlign.center,
            style: AppTheme.body.copyWith(
              color: AppTheme.inkMuted,
              fontSize: 13,
              height: 1.45,
            ),
          ),
        ),
        const SizedBox(height: 24),
        if (_error != null) ...[
          AuthErrorBanner(message: _error!),
          const SizedBox(height: 16),
        ],
        Text(
          'Masukkan PIN Baru',
          style: AppTheme.label.copyWith(
            color: AppTheme.inkMuted,
            fontSize: 12,
            fontWeight: FontWeight.w600,
          ),
        ),
        const SizedBox(height: 10),
        PinBoxesField(
          fieldKey: const Key('setupPinField'),
          controller: _pinController,
          focusNode: _pinFocus,
          obscure: !_showPin,
          enabled: !_loading,
          onChanged: (v) {
            setState(() {});
            if (v.length == 6) {
              _confirmPinFocus.requestFocus();
            }
          },
        ),
        const SizedBox(height: 20),
        Text(
          'Konfirmasi PIN',
          style: AppTheme.label.copyWith(
            color: AppTheme.inkMuted,
            fontSize: 12,
            fontWeight: FontWeight.w600,
          ),
        ),
        const SizedBox(height: 10),
        PinBoxesField(
          fieldKey: const Key('setupConfirmPinField'),
          controller: _confirmPinController,
          focusNode: _confirmPinFocus,
          obscure: !_showPin,
          enabled: !_loading,
          onChanged: (_) => setState(() {}),
        ),
        const SizedBox(height: 20),
        TextButton.icon(
          onPressed: () => setState(() => _showPin = !_showPin),
          icon: Icon(
            _showPin
                ? Icons.visibility_off_outlined
                : Icons.visibility_outlined,
            size: 18,
            color: AppTheme.inkMuted,
          ),
          label: Text(
            _showPin ? 'Sembunyikan angka PIN' : 'Tampilkan angka PIN',
            style: AppTheme.label.copyWith(
              color: AppTheme.inkMuted,
              fontSize: 13,
            ),
          ),
        ),
      ],
    );
  }
}
