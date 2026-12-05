import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/constants/api_constants.dart';
import '../../core/security/pin_security_service.dart';
import '../../core/theme/app_theme.dart';
import '../providers/app_providers.dart';
import 'pos_home_screen.dart';
import 'setup_screen.dart';

class PinLockScreen extends ConsumerStatefulWidget {
  const PinLockScreen({super.key});

  @override
  ConsumerState<PinLockScreen> createState() => _PinLockScreenState();
}

class _PinLockScreenState extends ConsumerState<PinLockScreen> {
  String _enteredPin = '';
  String? _errorMessage;
  bool _isLockedOut = false;
  Duration _remainingLockout = Duration.zero;
  Timer? _lockoutTimer;
  List<Map<String, dynamic>> _cashiers = [];
  String? _selectedCashierId;

  @override
  void initState() {
    super.initState();
    _loadCashiers();
    _checkLockoutStatus();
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
    final locked = await security.isLockedOut();
    if (locked) {
      final rem = await security.getRemainingLockout();
      setState(() {
        _isLockedOut = true;
        _remainingLockout = rem;
        _errorMessage = 'Terminal terkunci karena 5x kesalahan PIN.';
      });
      _startLockoutCountdown();
    } else {
      setState(() {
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

    // Verify offline PIN against selected Cashier profile (Argon2id)
    final matchedCashier = await security.verifyPinOffline(
      pin,
      cashierId: _selectedCashierId,
    );

    if (matchedCashier != null) {
      final deviceToken = await security.getDeviceToken();
      final storeInfo = await security.getStoreInfo();

      ref.read(cashierProvider.notifier).setLoggedInCashier(
            id: matchedCashier['id'],
            name: matchedCashier['name'],
            role: matchedCashier['role'] ?? 'CASHIER',
            storeId: matchedCashier['store_id'] ?? storeInfo?['id'] ?? 'default-store',
            storeName: matchedCashier['store_name'] ?? storeInfo?['name'] ?? 'Toko Utama',
            companyName: matchedCashier['company_name'] ?? storeInfo?['company_name'] ?? 'Chryspar Company',
            token: deviceToken,
          );

      if (mounted) {
        Navigator.of(context).pushReplacement(
          MaterialPageRoute(builder: (_) => const PosHomeScreen()),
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
          const SnackBar(content: Text('Kunci terminal kasir dibuka oleh Owner/Manager.')),
        );
      }
    } catch (_) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text('Gagal override online. Pastikan sesi Owner/Manager aktif dan terhubung ke internet.'),
            backgroundColor: Colors.red,
          ),
        );
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final cashierState = ref.watch(cashierProvider);

    return Scaffold(
      backgroundColor: AppTheme.bgSurface,
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 16),
            child: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                // Header Logo & Store info
                Container(
                  padding: const EdgeInsets.all(16),
                  decoration: BoxDecoration(
                    color: AppTheme.emeraldSurface,
                    shape: BoxShape.circle,
                  ),
                  child: const Icon(
                    Icons.point_of_sale,
                    size: 48,
                    color: AppTheme.primaryEmerald,
                  ),
                ),
                const SizedBox(height: 16),
                Text(
                  cashierState.storeName ?? 'Chryspar POS',
                  style: const TextStyle(
                    fontSize: 22,
                    fontWeight: FontWeight.bold,
                    color: AppTheme.slateDark,
                  ),
                ),
                const SizedBox(height: 4),
                const Text(
                  'Pilih Profil Kasir & Masukkan 6-Digit PIN',
                  style: TextStyle(
                    fontSize: 14,
                    color: AppTheme.slateMuted,
                  ),
                ),
                const SizedBox(height: 16),

                // Cashier Profile Picker (Quick-Switch)
                if (_cashiers.isNotEmpty) ...[
                  Wrap(
                    spacing: 8,
                    runSpacing: 8,
                    alignment: WrapAlignment.center,
                    children: _cashiers.map((c) {
                      final id = c['id'] as String?;
                      final name = c['name'] as String? ?? 'Kasir';
                      final selected = id == _selectedCashierId;
                      return ChoiceChip(
                        label: Text(name),
                        selected: selected,
                        selectedColor: AppTheme.emeraldSurface,
                        onSelected: _isLockedOut
                            ? null
                            : (_) {
                                setState(() {
                                  _selectedCashierId = id;
                                  _enteredPin = '';
                                  _errorMessage = null;
                                });
                              },
                      );
                    }).toList(),
                  ),
                  const SizedBox(height: 16),
                ] else ...[
                  const SizedBox(height: 8),
                ],

                // Lockout Banner
                if (_isLockedOut) ...[
                  Container(
                    padding: const EdgeInsets.all(12),
                    decoration: BoxDecoration(
                      color: Colors.red.shade50,
                      borderRadius: BorderRadius.circular(10),
                      border: Border.all(color: Colors.red.shade200),
                    ),
                    child: Column(
                      children: [
                        Row(
                          mainAxisAlignment: MainAxisAlignment.center,
                          children: [
                            const Icon(Icons.lock_clock, color: Colors.red, size: 20),
                            const SizedBox(width: 8),
                            Text(
                              'Terkunci 15 menit! Tunggu ${_remainingLockout.inMinutes}:${(_remainingLockout.inSeconds % 60).toString().padLeft(2, '0')}',
                              style: const TextStyle(
                                color: Colors.red,
                                fontWeight: FontWeight.bold,
                                fontSize: 14,
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 8),
                        TextButton.icon(
                          onPressed: _handleManagerOverride,
                          icon: const Icon(Icons.admin_panel_settings, size: 16),
                          label: const Text('Override Owner/Manager (Online)'),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 16),
                ],

                // Error Message
                if (_errorMessage != null && !_isLockedOut) ...[
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
                    decoration: BoxDecoration(
                      color: Colors.amber.shade50,
                      borderRadius: BorderRadius.circular(8),
                      border: Border.all(color: Colors.amber.shade300),
                    ),
                    child: Text(
                      _errorMessage!,
                      style: TextStyle(
                        color: Colors.amber.shade900,
                        fontSize: 13,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                  ),
                  const SizedBox(height: 16),
                ],

                // 6 PIN Dots Indicator
                Row(
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: List.generate(6, (index) {
                    final isFilled = index < _enteredPin.length;
                    return Container(
                      margin: const EdgeInsets.symmetric(horizontal: 6),
                      width: 16,
                      height: 16,
                      decoration: BoxDecoration(
                        shape: BoxShape.circle,
                        color: isFilled
                            ? AppTheme.primaryEmerald
                            : Colors.transparent,
                        border: Border.all(
                          color: isFilled
                              ? AppTheme.primaryEmerald
                              : AppTheme.slateMuted,
                          width: 2,
                        ),
                      ),
                    );
                  }),
                ),
                const SizedBox(height: 32),

                // Virtual Numeric Keypad
                Container(
                  constraints: const BoxConstraints(maxWidth: 300),
                  child: Column(
                    children: [
                      for (var row in [
                        ['1', '2', '3'],
                        ['4', '5', '6'],
                        ['7', '8', '9'],
                      ]) ...[
                        Row(
                          mainAxisAlignment: MainAxisAlignment.spaceEvenly,
                          children: row.map((d) => _buildNumpadButton(d)).toList(),
                        ),
                        const SizedBox(height: 12),
                      ],
                      Row(
                        mainAxisAlignment: MainAxisAlignment.spaceEvenly,
                        children: [
                          _buildActionKey(
                            label: 'C',
                            onTap: _onClear,
                            color: Colors.red.shade400,
                          ),
                          _buildNumpadButton('0'),
                          _buildActionKey(
                            icon: Icons.backspace_outlined,
                            onTap: _onBackspace,
                            color: AppTheme.slateMuted,
                          ),
                        ],
                      ),
                    ],
                  ),
                ),

                const SizedBox(height: 28),
                // Setup / Pairing link
                TextButton.icon(
                  onPressed: () {
                    Navigator.of(context).push(
                      MaterialPageRoute(builder: (_) => const SetupScreen()),
                    );
                  },
                  icon: const Icon(Icons.settings, size: 16),
                  label: const Text('Pengaturan / Pairing Toko'),
                  style: TextButton.styleFrom(
                    foregroundColor: AppTheme.slateMuted,
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildNumpadButton(String digit) {
    return InkWell(
      onTap: _isLockedOut ? null : () => _onKeyPress(digit),
      borderRadius: BorderRadius.circular(36),
      child: Container(
        width: 68,
        height: 68,
        decoration: BoxDecoration(
          shape: BoxShape.circle,
          color: Colors.white,
          border: Border.all(color: AppTheme.slateBorder),
          boxShadow: [
            BoxShadow(
              color: Colors.black.withValues(alpha: 0.03),
              blurRadius: 4,
              offset: const Offset(0, 2),
            ),
          ],
        ),
        alignment: Alignment.center,
        child: Text(
          digit,
          style: const TextStyle(
            fontSize: 24,
            fontWeight: FontWeight.bold,
            color: AppTheme.slateDark,
          ),
        ),
      ),
    );
  }

  Widget _buildActionKey({
    String? label,
    IconData? icon,
    required VoidCallback onTap,
    required Color color,
  }) {
    return InkWell(
      onTap: _isLockedOut ? null : onTap,
      borderRadius: BorderRadius.circular(36),
      child: Container(
        width: 68,
        height: 68,
        decoration: BoxDecoration(
          shape: BoxShape.circle,
          color: Colors.white,
          border: Border.all(color: AppTheme.slateBorder),
        ),
        alignment: Alignment.center,
        child: label != null
            ? Text(
                label,
                style: TextStyle(
                  fontSize: 20,
                  fontWeight: FontWeight.bold,
                  color: color,
                ),
              )
            : Icon(icon, color: color, size: 22),
      ),
    );
  }
}
