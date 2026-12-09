import 'dart:async';
import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/constants/api_constants.dart';
import '../../core/security/pin_security_service.dart';
import '../../core/theme/app_theme.dart';
import '../providers/app_providers.dart';
import '../widgets/app_ui.dart';
import '../widgets/auth_ui.dart';
import 'account_screen.dart';
import 'pos_shell.dart';
import 'setup_pin_screen.dart';
import 'sign_in_screen.dart';

class PinLockScreen extends ConsumerStatefulWidget {
  const PinLockScreen({super.key});

  @override
  ConsumerState<PinLockScreen> createState() => _PinLockScreenState();
}

class _PinLockScreenState extends ConsumerState<PinLockScreen> {
  String _enteredPin = '';
  String? _errorMessage;
  bool _isLockedOut = false;
  bool _isBanned = false;
  Duration _remainingLockout = Duration.zero;
  Timer? _lockoutTimer;
  List<Map<String, dynamic>> _cashiers = [];
  String? _selectedCashierId;

  @override
  void initState() {
    super.initState();
    _loadCashiers();
    _checkLockoutStatus();
    if (ref.read(terminalIdentityProvider).isTeam) {
      _refreshTeamStaff(silent: true);
    }
  }

  Future<void> _loadCashiers() async {
    final security = ref.read(pinSecurityProvider);
    final list = await security.getCashiers();
    if (!mounted) return;
    setState(() {
      _cashiers = list;
      if (list.isNotEmpty && _selectedCashierId == null) {
        _selectedCashierId = list.first['id'] as String?;
      }
    });
  }

  @override
  void dispose() {
    _lockoutTimer?.cancel();
    super.dispose();
  }

  Future<void> _checkLockoutStatus() async {
    final security = ref.read(pinSecurityProvider);
    final banned = await security.isBanned();
    if (banned) {
      setState(() {
        _isBanned = true;
        _isLockedOut = true;
        _remainingLockout = Duration.zero;
        _errorMessage = 'Akun diblokir karena terlalu banyak kesalahan PIN. Minta Owner membuka kunci / reset PIN di Web CMS.';
      });
      return;
    }

    final locked = await security.isLockedOut();
    if (locked) {
      final rem = await security.getRemainingLockout();
      setState(() {
        _isBanned = false;
        _isLockedOut = true;
        _remainingLockout = rem;
        _errorMessage = 'Device terkunci 15 menit karena 3x kesalahan PIN.';
      });
      _startLockoutCountdown();
    } else {
      setState(() {
        _isBanned = false;
        _isLockedOut = false;
        _remainingLockout = Duration.zero;
      });
    }
  }

  void _startLockoutCountdown() {
    _lockoutTimer?.cancel();
    _lockoutTimer = Timer.periodic(const Duration(seconds: 1), (timer) {
      if (_remainingLockout.inSeconds <= 1) {
        timer.cancel();
        _checkLockoutStatus();
      } else {
        setState(() {
          _remainingLockout = _remainingLockout - const Duration(seconds: 1);
        });
      }
    });
  }

  void _onKeyPress(String digit) {
    if (_isLockedOut || _enteredPin.length >= 6) return;
    setState(() {
      _enteredPin += digit;
      _errorMessage = null;
    });

    if (_enteredPin.length == 6) {
      _verifyPin(_enteredPin);
    }
  }

  void _onBackspace() {
    if (_enteredPin.isNotEmpty && !_isLockedOut) {
      setState(() {
        _enteredPin = _enteredPin.substring(0, _enteredPin.length - 1);
        _errorMessage = null;
      });
    }
  }

  void _onClear() {
    if (!_isLockedOut) {
      setState(() {
        _enteredPin = '';
        _errorMessage = null;
      });
    }
  }

  Future<void> _verifyPin(String pin) async {
    final security = ref.read(pinSecurityProvider);
    final identity = ref.read(terminalIdentityProvider);

    var matchedCashier = await security.verifyPinOffline(
      pin,
      cashierId: _selectedCashierId,
    );

    if (matchedCashier == null && identity.isTeam && !_isLockedOut) {
      final refreshed = await _refreshTeamStaff(silent: true);
      if (refreshed) {
        matchedCashier = await security.verifyPinOffline(
          pin,
          cashierId: _selectedCashierId,
        );
      }
    }

    if (matchedCashier != null) {
      final deviceToken = await security.getDeviceToken();

      ref.read(cashierProvider.notifier).setLoggedInCashier(
            id: matchedCashier['id'],
            name: matchedCashier['name'],
            role: matchedCashier['role'] ?? 'CASHIER',
            storeId: matchedCashier['store_id'] ?? identity.storeId ?? '',
            storeName: identity.outletLabel,
            companyName: identity.companyLabel,
            token: deviceToken,
          );

      if (mounted) {
        Navigator.of(context).pushReplacement(
          MaterialPageRoute(builder: (_) => const PosShell()),
        );
      }
    } else {
      await _checkLockoutStatus();
      if (!_isLockedOut) {
        final failed = await security.getFailedAttempts();
        final remaining = PinSecurityService.maxFailedAttempts - failed;
        setState(() {
          _enteredPin = '';
          _errorMessage = 'PIN tidak cocok! Sisa $remaining kesempatan.';
        });
      }
    }
  }

  Future<void> _handleManagerOverride() async {
    final security = ref.read(pinSecurityProvider);
    final dio = ref.read(dioProvider);
    final serverUrl = await security.getServerUrl() ?? ApiConstants.defaultBaseUrl;
    final targetId = _selectedCashierId;

    if (targetId == null) return;
    try {
      await dio.patch(
        '$serverUrl${ApiConstants.userById(targetId)}',
        data: {'unlock': true},
      );
      await security.resetFailedAttempts();
      await _checkLockoutStatus();
      if (mounted) {
        setState(() {
          _enteredPin = '';
          _errorMessage = null;
        });
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Kunci Device kasir dibuka oleh Owner/Manager.')),
        );
      }
    } catch (_) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text('Gagal override online. Pastikan sesi Owner/Manager aktif dan terhubung ke internet.'),
            backgroundColor: AppTheme.danger,
          ),
        );
      }
    }
  }

  bool _refreshingStaff = false;

  Future<bool> _refreshTeamStaff({bool silent = false}) async {
    final identity = ref.read(terminalIdentityProvider);
    final storeId = identity.storeId;
    if (storeId == null || storeId.isEmpty) return false;

    if (!silent) {
      setState(() {
        _refreshingStaff = true;
        _errorMessage = null;
      });
    }

    try {
      final security = ref.read(pinSecurityProvider);
      final dio = ref.read(dioProvider);
      final serverUrl = await security.getServerUrl() ?? ApiConstants.defaultBaseUrl;
      final token = await security.getDeviceToken();
      final fingerprint = await security.getOrCreateDeviceFingerprint();

      if (token == null || token.isEmpty) {
        if (!silent) throw Exception('Token perangkat tidak ditemukan.');
        return false;
      }

      final staffRes = await dio.get(
        '$serverUrl${ApiConstants.storeStaff(storeId)}',
        options: Options(
          headers: {
            'Authorization': 'Bearer $token',
            'X-Device-Fingerprint': fingerprint,
          },
        ),
      );
      if (staffRes.data['success'] == true) {
        final rawStaff = staffRes.data['data'] as List<dynamic>? ?? const [];
        final cashiers = rawStaff.map((c) => Map<String, dynamic>.from(c as Map)).map((c) {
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
            'store_id': storeId,
            'store_name': identity.outletLabel,
            'company_name': identity.companyLabel,
          };
        }).toList();
        await security.saveCashiers(cashiers);
        if (await security.isBanned() &&
            cashiers.any((c) => c['is_banned'] != true && (c['failed_attempts'] ?? 0) == 0)) {
          await security.resetFailedAttempts();
          await _checkLockoutStatus();
        }
        await _loadCashiers();
        return true;
      }
      return false;
    } catch (_) {
      if (!silent && mounted) {
        setState(() => _errorMessage = 'Gagal memuat daftar staf dari server.');
      }
      return false;
    } finally {
      if (!silent && mounted) setState(() => _refreshingStaff = false);
    }
  }

  void _openSetupPin(Map<String, dynamic> cashier) {
    final identity = ref.read(terminalIdentityProvider);
    final id = cashier['id'] as String?;
    if (id == null || identity.storeId == null) return;
    Navigator.of(context).push(
      MaterialPageRoute(
        builder: (_) => SetupPinScreen(
          userId: id,
          userName: (cashier['name'] as String?) ?? 'Kasir',
          storeId: identity.storeId!,
          storeName: identity.outletLabel,
          companyName: identity.companyLabel,
        ),
      ),
    );
  }

  void _openAccountSettings() {
    Navigator.of(context).push(
      smoothRoute(const AccountScreen()),
    );
  }

  @override
  Widget build(BuildContext context) {
    final identity = ref.watch(terminalIdentityProvider);
    final selectedCashier = _cashiers.cast<Map<String, dynamic>?>().firstWhere(
          (c) => c?['id'] == _selectedCashierId,
          orElse: () => _cashiers.isNotEmpty ? _cashiers.first : null,
        );
    final selectedNeedsPin = selectedCashier != null &&
        ((selectedCashier['pin_hash'] as String?) ?? '').isEmpty;

    return Scaffold(
      backgroundColor: AppTheme.canvas,
      body: Column(
        children: [
          Container(
            color: AppTheme.ink,
            padding: const EdgeInsets.fromLTRB(16, 8, 16, 32),
            child: SafeArea(
              bottom: false,
              child: Column(
                children: [
                  Row(
                    children: [
                      IconButton(
                        onPressed: _openAccountSettings,
                        tooltip: 'Account Setting',
                        icon: const Icon(
                          Icons.account_circle_outlined,
                          color: Colors.white,
                        ),
                      ),
                      Expanded(
                        child: Center(
                          child: StatusPill(
                            label: identity.isPaired
                                ? '${identity.outletLabel} · ${identity.isSolo ? 'Solo Lokal' : 'Device Bound'}'
                                : identity.outletLabel,
                            tone: identity.isPaired ? PillTone.success : PillTone.warn,
                          ),
                        ),
                      ),
                      const SizedBox(width: 48),
                    ],
                  ),
                  const SizedBox(height: 20),
                  ClipRRect(
                    borderRadius: BorderRadius.circular(14),
                    child: Image.asset(
                      'assets/images/chryspar_logo.png',
                      width: 56,
                      height: 56,
                      fit: BoxFit.contain,
                    ),
                  ),
                  const SizedBox(height: 16),
                  if (identity.isPaired) ...[
                    Text(
                      identity.companyLabel.toUpperCase(),
                      textAlign: TextAlign.center,
                      style: AppTheme.label.copyWith(color: AppTheme.inkSubtle),
                    ),
                    const SizedBox(height: 8),
                  ],
                  Text(
                    'Enter Your 6-Digit PIN',
                    textAlign: TextAlign.center,
                    style: AppTheme.pageTitle.copyWith(color: Colors.white),
                  ),
                  const SizedBox(height: 16),
                  Row(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: List.generate(6, (index) {
                      final filled = index < _enteredPin.length;
                      return Container(
                        width: 44,
                        height: 44,
                        margin: const EdgeInsets.symmetric(horizontal: 4),
                        alignment: Alignment.center,
                        decoration: filled
                            ? const BoxDecoration(color: Colors.white, shape: BoxShape.circle)
                            : null,
                        child: filled
                            ? null
                            : Container(
                                width: 16,
                                height: 16,
                                decoration: const BoxDecoration(
                                  shape: BoxShape.circle,
                                  color: AppTheme.inkBorder,
                                ),
                              ),
                      );
                    }),
                  ),
                  if (_cashiers.length > 1) ...[
                    const SizedBox(height: 12),
                    Wrap(
                      spacing: 8,
                      runSpacing: 8,
                      alignment: WrapAlignment.center,
                      children: _cashiers.map((c) {
                        final selected = c['id'] == _selectedCashierId;
                        return GestureDetector(
                          onTap: _isLockedOut
                              ? null
                              : () => setState(() {
                                    _selectedCashierId = c['id'] as String?;
                                    _enteredPin = '';
                                    _errorMessage = null;
                                  }),
                          child: Container(
                            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
                            decoration: BoxDecoration(
                              color: selected ? Colors.white : Colors.transparent,
                              borderRadius: BorderRadius.circular(999),
                              border: Border.all(
                                color: selected ? Colors.white : AppTheme.inkBorder,
                              ),
                            ),
                            child: Text(
                              c['name'] as String? ?? 'Kasir',
                              style: AppTheme.label.copyWith(
                                color: selected ? AppTheme.ink : AppTheme.inkSubtle,
                              ),
                            ),
                          ),
                        );
                      }).toList(),
                    ),
                  ],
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
                padding: const EdgeInsets.fromLTRB(24, 20, 24, 24),
                child: Column(
                  children: [
                    Text(
                      'Forgot PIN? Contact Manager',
                      style: AppTheme.meta.copyWith(color: AppTheme.inkMuted),
                    ),
                    TextButton(
                      onPressed: _openAccountSettings,
                      child: Text(
                        'ACCOUNT SETTING',
                        style: AppTheme.label.copyWith(
                          color: AppTheme.ink,
                          decoration: TextDecoration.underline,
                        ),
                      ),
                    ),
                    if (identity.isTeam)
                      TextButton(
                        onPressed: () => Navigator.of(context).push(
                          MaterialPageRoute(builder: (_) => const SignInScreen()),
                        ),
                        child: Text(
                          'TAMBAH / DAFTAR KASIR',
                          style: AppTheme.label.copyWith(
                            color: AppTheme.inkMuted,
                            decoration: TextDecoration.underline,
                          ),
                        ),
                      ),
                    if (_cashiers.isEmpty && identity.isTeam) ...[
                      const SizedBox(height: 12),
                      Container(
                        width: double.infinity,
                        padding: const EdgeInsets.all(12),
                        decoration: BoxDecoration(
                          color: AppTheme.warnSoft,
                          borderRadius: BorderRadius.circular(AppTheme.radiusMd),
                        ),
                        child: Column(
                          children: [
                            Text(
                              'Belum ada staf di toko ini. Tambahkan kasir di Web CMS lalu muat ulang.',
                              textAlign: TextAlign.center,
                              style: AppTheme.body.copyWith(color: AppTheme.warn),
                            ),
                            const SizedBox(height: 8),
                            OutlinedButton.icon(
                              onPressed: _refreshingStaff ? null : _refreshTeamStaff,
                              icon: const Icon(Icons.refresh, size: 18),
                              label: Text(_refreshingStaff ? 'Memuat...' : 'Muat Ulang Staf'),
                            ),
                          ],
                        ),
                      ),
                    ] else if (selectedNeedsPin) ...[
                      const SizedBox(height: 12),
                      SizedBox(
                        width: double.infinity,
                        child: ElevatedButton.icon(
                          onPressed: () => _openSetupPin(selectedCashier),
                          icon: const Icon(Icons.pin_outlined, size: 18),
                          label: Text('Atur PIN Pertama Kali (${selectedCashier['name'] ?? 'Kasir'})'),
                        ),
                      ),
                    ],
                    if (_isLockedOut || _errorMessage != null) ...[
                      const SizedBox(height: 12),
                      Container(
                        width: double.infinity,
                        padding: const EdgeInsets.all(12),
                        decoration: BoxDecoration(
                          color: AppTheme.warnSoft,
                          borderRadius: BorderRadius.circular(AppTheme.radiusMd),
                          border: Border.all(color: AppTheme.warn.withValues(alpha: 0.4)),
                        ),
                        child: Column(
                          children: [
                            Text(
                              _isBanned
                                  ? (_errorMessage ?? 'Akun diblokir. Hubungi Owner di Web CMS.')
                                  : _isLockedOut
                                      ? 'Terkunci! Tunggu ${_remainingLockout.inMinutes}:${(_remainingLockout.inSeconds % 60).toString().padLeft(2, '0')}'
                                      : _errorMessage!,
                              textAlign: TextAlign.center,
                              style: AppTheme.label.copyWith(color: AppTheme.warn),
                            ),
                            if (_isLockedOut)
                              TextButton(
                                onPressed: _handleManagerOverride,
                                child: Text(
                                  'Override Owner/Manager (Online)',
                                  style: AppTheme.label.copyWith(color: AppTheme.warn),
                                ),
                              ),
                          ],
                        ),
                      ),
                    ],
                    const SizedBox(height: 20),
                    _buildKeypad(),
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
      onTap: _isLockedOut ? null : () => _onKeyPress(digit),
      child: Text(digit, style: AppTheme.hero.copyWith(color: AppTheme.ink)),
    );
  }

  Widget _buildActionKey({String? label, IconData? icon, required VoidCallback onTap}) {
    return _keypadButton(
      onTap: _isLockedOut ? null : onTap,
      filled: false,
      child: label != null
          ? Text(label, style: AppTheme.hero.copyWith(color: AppTheme.inkMuted))
          : Icon(icon, color: AppTheme.inkMuted, size: 24),
    );
  }

  Widget _keypadButton({
    required VoidCallback? onTap,
    required Widget child,
    bool filled = true,
  }) {
    return SizedBox(
      width: 80,
      height: 80,
      child: Material(
        color: filled ? AppTheme.surface : Colors.transparent,
        shape: CircleBorder(
          side: BorderSide(color: filled ? AppTheme.border : Colors.transparent),
        ),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: onTap,
          child: Center(child: child),
        ),
      ),
    );
  }
}
