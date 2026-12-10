import 'package:dio/dio.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/constants/api_constants.dart';
import '../../core/theme/app_theme.dart';
import '../providers/app_providers.dart';
import '../widgets/auth_ui.dart';
import 'pin_lock_screen.dart';
import 'pos_shell.dart';

/// Self-service 6-digit POS PIN setup using the same 6-dot + circular keypad UI as PinLockScreen.
class SetupPinScreen extends ConsumerStatefulWidget {
  final String userId;
  final String userName;
  final String storeId;
  final String storeName;
  final String companyName;
  final String? staffUserId;

  const SetupPinScreen({
    super.key,
    required this.userId,
    required this.userName,
    required this.storeId,
    required this.storeName,
    required this.companyName,
    this.staffUserId,
  });

  @override
  ConsumerState<SetupPinScreen> createState() => _SetupPinScreenState();
}

class _SetupPinScreenState extends ConsumerState<SetupPinScreen> {
  String _firstPin = '';
  String _enteredPin = '';
  bool _confirming = false;
  bool _loading = false;
  String? _error;

  void _onKeyPress(String digit) {
    if (_loading || _enteredPin.length >= 6) return;
    setState(() {
      _enteredPin += digit;
      _error = null;
    });

    if (_enteredPin.length == 6) {
      if (!_confirming) {
        setState(() {
          _firstPin = _enteredPin;
          _enteredPin = '';
          _confirming = true;
        });
      } else {
        if (_enteredPin != _firstPin) {
          setState(() {
            _enteredPin = '';
            _error = 'Konfirmasi PIN tidak cocok. Ulangi konfirmasi PIN.';
          });
        } else {
          _submitPin(_firstPin);
        }
      }
    }
  }

  void _onBackspace() {
    if (_loading || _enteredPin.isEmpty) return;
    setState(() {
      _enteredPin = _enteredPin.substring(0, _enteredPin.length - 1);
      _error = null;
    });
  }

  void _onClear() {
    if (_loading) return;
    setState(() {
      _enteredPin = '';
      _error = null;
    });
  }

  void _restartPin() {
    if (_loading) return;
    setState(() {
      _firstPin = '';
      _enteredPin = '';
      _confirming = false;
      _error = null;
    });
  }

  Future<void> _submitPin(String pin) async {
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

      final hasFirebaseUser = FirebaseAuth.instance.currentUser != null;
      final isStaffSetup = widget.staffUserId != null &&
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
        final synced = rawStaff.map((c) => Map<String, dynamic>.from(c as Map)).map((c) {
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
        }).toList();
        await security.saveCashiers(synced);
        if (!isStaffSetup) {
          final current = synced.where((c) => c['id'] == widget.userId).firstOrNull;
          ref.read(cashierProvider.notifier).setLoggedInCashier(
                id: widget.userId,
                name: (current?['name'] as String?) ?? widget.userName,
                role: (current?['role'] as String?) ?? 'CASHIER',
                storeId: widget.storeId,
                storeName: widget.storeName,
                companyName: widget.companyName,
                token: deviceToken,
              );
        }
      } else if (!isStaffSetup) {
        ref.read(cashierProvider.notifier).setLoggedInCashier(
              id: widget.userId,
              name: widget.userName,
              role: 'CASHIER',
              storeId: widget.storeId,
              storeName: widget.storeName,
              companyName: widget.companyName,
              token: deviceToken,
            );
      }

      await ref.read(terminalIdentityProvider.notifier).refresh();
      if (!mounted) return;
      Navigator.of(context).pushAndRemoveUntil(
        smoothRoute(isStaffSetup ? const PinLockScreen() : const PosShell()),
        (route) => false,
      );
    } on DioException catch (e) {
      if (!mounted) return;
      final body = e.response?.data;
      final msg = body is Map && body['message'] is String
          ? body['message'] as String
          : 'Gagal menyimpan PIN. Coba lagi.';
      setState(() {
        _enteredPin = '';
        _error = msg;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _enteredPin = '';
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
      body: Column(
        children: [
          Container(
            color: AppTheme.ink,
            padding: const EdgeInsets.fromLTRB(16, 16, 16, 32),
            child: SafeArea(
              bottom: false,
              child: Column(
                children: [
                  Text(
                    widget.storeName.toUpperCase(),
                    textAlign: TextAlign.center,
                    style: AppTheme.label.copyWith(color: AppTheme.inkSubtle),
                  ),
                  const SizedBox(height: 8),
                  Text(
                    _confirming ? 'Konfirmasi PIN 6-Digit' : 'Buat PIN 6-Digit',
                    textAlign: TextAlign.center,
                    style: AppTheme.pageTitle.copyWith(color: Colors.white),
                  ),
                  const SizedBox(height: 6),
                  Text(
                    _confirming
                        ? 'Masukkan ulang PIN yang baru dibuat (${widget.userName}).'
                        : 'Halo ${widget.userName}, buat PIN baru untuk membuka POS.',
                    textAlign: TextAlign.center,
                    style: AppTheme.meta.copyWith(color: AppTheme.inkSubtle),
                  ),
                  const SizedBox(height: 20),
                  Row(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: List.generate(6, (index) {
                      final filled = index < _enteredPin.length;
                      return Container(
                        width: 44,
                        height: 44,
                        margin: const EdgeInsets.symmetric(horizontal: 4),
                        alignment: Alignment.center,
                        child: filled
                            ? Container(
                                width: 32,
                                height: 32,
                                decoration: const BoxDecoration(
                                  color: Colors.white,
                                  shape: BoxShape.circle,
                                ),
                              )
                            : Container(
                                width: 16,
                                height: 16,
                                decoration: BoxDecoration(
                                  shape: BoxShape.circle,
                                  color: Colors.white.withValues(alpha: 0.2),
                                  border: Border.all(
                                    color: AppTheme.inkSubtle.withValues(alpha: 0.4),
                                  ),
                                ),
                              ),
                      );
                    }),
                  ),
                ],
              ),
            ),
          ),
          Expanded(
            child: Container(
              width: double.infinity,
              decoration: const BoxDecoration(
                color: AppTheme.canvas,
                borderRadius: BorderRadius.vertical(top: Radius.circular(AppTheme.radiusSheet)),
              ),
              child: SingleChildScrollView(
                padding: const EdgeInsets.fromLTRB(24, 24, 24, 24),
                child: Column(
                  children: [
                    if (_error != null) ...[
                      AuthErrorBanner(message: _error!),
                      const SizedBox(height: 16),
                    ],
                    if (_loading)
                      const Padding(
                        padding: EdgeInsets.symmetric(vertical: 48),
                        child: CircularProgressIndicator(),
                      )
                    else
                      _buildKeypad(),
                    if (_confirming && !_loading) ...[
                      const SizedBox(height: 16),
                      TextButton(
                        onPressed: _restartPin,
                        child: Text(
                          'Buat Ulang PIN',
                          style: AppTheme.label.copyWith(
                            color: AppTheme.inkMuted,
                            decoration: TextDecoration.underline,
                          ),
                        ),
                      ),
                    ],
                  ],
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildKeypad() {
    return SizedBox(
      width: 280,
      child: Column(
        children: [
          for (final row in [
            ['1', '2', '3'],
            ['4', '5', '6'],
            ['7', '8', '9'],
          ]) ...[
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: row.map((d) => _buildNumpadButton(d)).toList(),
            ),
            const SizedBox(height: 16),
          ],
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              _buildActionKey(label: 'C', onTap: _onClear),
              _buildNumpadButton('0'),
              _buildActionKey(icon: Icons.backspace_outlined, onTap: _onBackspace),
            ],
          ),
        ],
      ),
    );
  }

  Widget _buildNumpadButton(String digit) {
    return _keypadButton(
      onTap: () => _onKeyPress(digit),
      child: Text(digit, style: AppTheme.hero.copyWith(color: AppTheme.ink)),
    );
  }

  Widget _buildActionKey({String? label, IconData? icon, required VoidCallback onTap}) {
    return _keypadButton(
      onTap: onTap,
      filled: false,
      child: label != null
          ? Text(label, style: AppTheme.hero.copyWith(color: AppTheme.inkMuted))
          : Icon(icon, color: AppTheme.inkMuted, size: 24),
    );
  }

  Widget _keypadButton({
    required VoidCallback onTap,
    required Widget child,
    bool filled = true,
  }) {
    return SizedBox(
      width: 80,
      height: 80,
      child: Material(
        color: filled ? AppTheme.surface : Colors.transparent,
        shape: CircleBorder(
          side: filled ? const BorderSide(color: AppTheme.border) : BorderSide.none,
        ),
        child: InkWell(
          customBorder: const CircleBorder(),
          onTap: onTap,
          child: Center(child: child),
        ),
      ),
    );
  }
}
