import 'dart:async';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/constants/api_constants.dart';
import '../../core/l10n/l10n_ext.dart';
import '../../core/security/pin_security_service.dart';
import '../../core/theme/app_theme.dart';
import '../../core/utils/responsive.dart';
import '../../l10n/app_localizations.dart';
import '../providers/app_providers.dart';
import '../widgets/auth_ui.dart';
import 'pos_shell.dart';
import 'setup_mode_view.dart';
import 'setup_pin_view.dart';

class PinLockView extends ConsumerStatefulWidget {
  const PinLockView({super.key});

  @override
  ConsumerState<PinLockView> createState() => _PinLockViewState();
}

class _PinLockViewState extends ConsumerState<PinLockView> {
  String _enteredPin = '';
  String? _errorMessage;
  bool _isLockedOut = false;
  bool _isBanned = false;
  bool _verifying = false;
  Duration _remainingLockout = Duration.zero;
  Timer? _lockoutTimer;
  List<Map<String, dynamic>> _cashiers = [];
  String? _selectedCashierId;
  String _serverUrl = ApiConstants.defaultBaseUrl;

  @override
  void initState() {
    super.initState();
    _initLockScreen();
    if (ref.read(terminalIdentityProvider).isTeam) {
      _refreshTeamStaff(silent: true);
    }
  }

  Future<void> _initLockScreen() async {
    await _loadCashiers();
    await _checkLockoutStatus();
  }

  Future<void> _loadCashiers() async {
    final security = ref.read(pinSecurityProvider);
    final isSolo = ref.read(terminalIdentityProvider).isSolo;
    final results = await Future.wait<Object?>([
      security.getServerUrl(),
      security.getCashiers(),
    ]);
    final serverUrl = (results[0] as String?) ?? ApiConstants.defaultBaseUrl;
    final list = results[1] as List<Map<String, dynamic>>;
    if (!mounted) return;
    setState(() {
      _serverUrl = serverUrl;
      _cashiers = list;
      if (list.isNotEmpty &&
          _selectedCashierId == null &&
          (isSolo || list.length == 1)) {
        _selectedCashierId = list.first['id'] as String?;
      }
      if (_selectedCashierId != null &&
          !list.any((c) => c['id'] == _selectedCashierId)) {
        _selectedCashierId = (isSolo || list.length == 1) && list.isNotEmpty
            ? list.first['id'] as String?
            : null;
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
    final isSolo = ref.read(terminalIdentityProvider).isSolo;
    final cashierId = _selectedCashierId;
    final banned = isSolo
        ? false
        : await security.isBanned(cashierId: cashierId);
    if (!mounted) return;
    if (banned) {
      _lockoutTimer?.cancel();
      setState(() {
        _isBanned = true;
        _isLockedOut = true;
        _remainingLockout = Duration.zero;
        _errorMessage = 'Akun diblokir karena terlalu banyak kesalahan PIN. Minta Owner membuka kunci / reset PIN di Web CMS.';
      });
      return;
    }

    final locked = await security.isLockedOut(cashierId: cashierId);
    if (!mounted) return;
    if (locked) {
      final rem = await security.getRemainingLockout(cashierId: cashierId);
      if (!mounted) return;
      setState(() {
        _isBanned = false;
        _isLockedOut = true;
        _remainingLockout = rem;
        _errorMessage = 'Device terkunci 15 menit karena 3x kesalahan PIN.';
      });
      _startLockoutCountdown();
    } else {
      _lockoutTimer?.cancel();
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
      if (!mounted) {
        timer.cancel();
        return;
      }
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
    if (mounted) setState(() => _verifying = true);
    try {
      await _verifyPinInternal(pin);
    } finally {
      if (mounted) setState(() => _verifying = false);
    }
  }

  Future<void> _verifyPinInternal(String pin) async {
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
      if (!mounted) return;

      ref
          .read(cashierProvider.notifier)
          .setLoggedInCashier(
            id: matchedCashier['id'],
            name: matchedCashier['name'],
            role: matchedCashier['role'] ?? 'CASHIER',
            storeId: matchedCashier['store_id'] ?? identity.storeId ?? '',
            storeName: identity.outletLabel,
            companyName: identity.companyLabel,
            token: deviceToken,
          );

      Navigator.of(context)
          .pushReplacement(MaterialPageRoute(builder: (_) => const PosShell()));
    } else {
      await _checkLockoutStatus();
      if (!mounted) return;
      if (!_isLockedOut) {
        final failed = await security.getFailedAttempts(
          cashierId: _selectedCashierId,
        );
        if (!mounted) return;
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
    final serverUrl =
        await security.getServerUrl() ?? ApiConstants.defaultBaseUrl;
    final targetId = _selectedCashierId;

    if (targetId == null) return;
    try {
      await dio.patch(
        '$serverUrl${ApiConstants.userById(targetId)}',
        data: {'unlock': true},
      );
      await security.resetFailedAttempts(cashierId: targetId);
      await _checkLockoutStatus();
      if (mounted) {
        setState(() {
          _enteredPin = '';
          _errorMessage = null;
        });
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text('Kunci Device kasir dibuka oleh Owner/Manager.'),
          ),
        );
      }
    } catch (_) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text(
              'Gagal override online. Pastikan sesi Owner/Manager aktif dan terhubung ke internet.',
            ),
            backgroundColor: AppTheme.danger,
          ),
        );
      }
    }
  }

  Future<bool> _refreshTeamStaff({bool silent = false}) async {
    final identity = ref.read(terminalIdentityProvider);
    final storeId = identity.storeId;
    if (storeId == null || storeId.isEmpty) return false;

    if (!silent) {
      setState(() => _errorMessage = null);
    }

    try {
      final security = ref.read(pinSecurityProvider);
      final dio = ref.read(dioProvider);
      final serverUrl =
          await security.getServerUrl() ?? ApiConstants.defaultBaseUrl;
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
        final cashiers = rawStaff
            .map((c) => Map<String, dynamic>.from(c as Map))
            .map((c) {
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
                'store_name': identity.outletLabel,
                'company_name': identity.companyLabel,
              };
            })
            .toList();
        await security.saveCashiers(cashiers);
        await ref.read(databaseProvider).syncStaffProfiles(cashiers);
        for (final c in cashiers) {
          final id = c['id'] as String?;
          if (id == null) continue;
          if (await security.isBanned(cashierId: id) &&
              c['is_banned'] != true &&
              (c['failed_attempts'] ?? 0) == 0) {
            await security.resetFailedAttempts(cashierId: id);
          }
        }
        await _loadCashiers();
        await _checkLockoutStatus();
        return true;
      }
      return false;
    } catch (_) {
      if (!silent && mounted) {
        setState(() => _errorMessage = 'Gagal memuat daftar staf dari server.');
      }
      return false;
    }
  }

  void _openSetupPin(Map<String, dynamic> cashier) {
    final identity = ref.read(terminalIdentityProvider);
    final id = cashier['id'] as String?;
    if (id == null || identity.storeId == null) return;
    Navigator.of(context).push(
      MaterialPageRoute(
        builder: (_) => SetupPinView(
          userId: id,
          userName: (cashier['name'] as String?) ?? 'Kasir',
          storeId: identity.storeId!,
          storeName: identity.outletLabel,
          companyName: identity.companyLabel,
          staffUserId: cashier['id']?.toString(),
        ),
      ),
    );
  }

  Future<void> _handleSoloResetPin() async {
    final l10n = context.l10n;
    final biometric = ref.read(biometricAuthProvider);
    final available = await biometric.isBiometricAvailable();
    if (!mounted) return;

    if (available) {
      final ok = await biometric.authenticate(
        localizedReason: l10n.pinBiometricReason,
      );
      if (!mounted) return;
      if (!ok) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(l10n.pinBiometricFailed),
            backgroundColor: AppTheme.danger,
          ),
        );
        return;
      }
      await _showSoloNewPinDialog();
      return;
    }

    final confirmed = await showDialog<bool>(
      context: context,
      builder: (dialogCtx) => AlertDialog(
        title: Text(l10n.pinBiometricUnavailableTitle),
        content: Text(l10n.pinBiometricUnavailableBody),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(dialogCtx).pop(false),
            child: Text(l10n.commonCancel),
          ),
          ElevatedButton(
            onPressed: () => Navigator.of(dialogCtx).pop(true),
            child: Text(l10n.pinResetAndWipe),
          ),
        ],
      ),
    );
    if (confirmed != true || !mounted) return;

    await ref.read(pinSecurityProvider).clearTerminalData();
    await ref.read(databaseProvider).clearLocalSessionData();
    ref.read(cashierProvider.notifier).logout();
    await ref.read(terminalIdentityProvider.notifier).refresh();
    if (!mounted) return;
    Navigator.of(
      context,
    ).pushAndRemoveUntil(smoothRoute(const SetupModeView()), (route) => false);
  }

  Future<void> _showSoloNewPinDialog() async {
    final updated = await showDialog<bool>(
      context: context,
      barrierDismissible: false,
      builder: (_) => _SoloNewPinDialog(
        onSave: (pin) => ref.read(pinSecurityProvider).resetSoloPin(pin),
      ),
    );

    if (updated == true && mounted) {
      _lockoutTimer?.cancel();
      setState(() {
        _enteredPin = '';
        _errorMessage = null;
        _isLockedOut = false;
        _isBanned = false;
        _remainingLockout = Duration.zero;
      });
      await _loadCashiers();
      await _checkLockoutStatus();
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('PIN berhasil diperbarui.'),
          backgroundColor: AppTheme.success,
        ),
      );
    }
  }

  void _selectCashier(Map<String, dynamic> cashier) {
    final needsPin = ((cashier['pin_hash'] as String?) ?? '').isEmpty;
    if (needsPin) {
      _openSetupPin(cashier);
      return;
    }
    setState(() {
      _selectedCashierId = cashier['id'] as String?;
      _enteredPin = '';
      _errorMessage = null;
    });
    _checkLockoutStatus();
  }

  String _roleLabel(String? role) {
    switch ((role ?? '').toUpperCase()) {
      case 'OWNER':
        return 'Pemilik';
      case 'MANAGER':
        return 'Manajer';
      default:
        return 'Kasir';
    }
  }

  Widget _buildAccountSelector(AppLocalizations l10n) {
    final identity = ref.read(terminalIdentityProvider);
    return Column(
      children: [
        Container(
          width: 48,
          height: 48,
          decoration: BoxDecoration(
            color: AppTheme.fill,
            borderRadius: BorderRadius.circular(AppTheme.radiusMd),
            border: Border.all(color: AppTheme.border),
          ),
          child: const Icon(
            Icons.people_outline_rounded,
            size: 22,
            color: AppTheme.ink,
          ),
        ),
        const SizedBox(height: 12),
        Text(
          'Pilih Akun Kasir',
          textAlign: TextAlign.center,
          style: AppTheme.hero.copyWith(color: AppTheme.ink),
        ),
        const SizedBox(height: 4),
        Text(
          '${identity.outletLabel} · ${identity.companyLabel}',
          textAlign: TextAlign.center,
          style: AppTheme.meta.copyWith(
            fontWeight: FontWeight.w400,
            color: AppTheme.inkMuted,
          ),
        ),
        const SizedBox(height: 20),
        ListView.separated(
          shrinkWrap: true,
          physics: const NeverScrollableScrollPhysics(),
          itemCount: _cashiers.length,
          separatorBuilder: (_, _) => const SizedBox(height: 10),
          itemBuilder: (context, index) {
            final cashier = _cashiers[index];
            final name = (cashier['name'] as String?) ?? 'Kasir';
            final initial = name.trim().isNotEmpty
                ? name.trim()[0].toUpperCase()
                : 'K';
            final rawAvatar = (cashier['avatar_url'] as String? ?? '').trim();
            final resolvedAvatar = rawAvatar.isEmpty
                ? null
                : (rawAvatar.startsWith('http://') ||
                      rawAvatar.startsWith('https://'))
                ? rawAvatar
                : '$_serverUrl$rawAvatar';

            return Material(
              color: AppTheme.surface,
              borderRadius: BorderRadius.circular(AppTheme.radiusMd),
              child: InkWell(
                onTap: () => _selectCashier(cashier),
                borderRadius: BorderRadius.circular(AppTheme.radiusMd),
                child: Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 14,
                    vertical: 12,
                  ),
                  decoration: BoxDecoration(
                    borderRadius: BorderRadius.circular(AppTheme.radiusMd),
                    border: Border.all(color: AppTheme.border),
                  ),
                  child: Row(
                    children: [
                      CircleAvatar(
                        radius: 20,
                        backgroundColor: AppTheme.fill,
                        backgroundImage: resolvedAvatar != null
                            ? NetworkImage(resolvedAvatar)
                            : null,
                        onBackgroundImageError: resolvedAvatar != null
                            ? (_, _) {}
                            : null,
                        child: resolvedAvatar == null
                            ? Text(
                                initial,
                                style: AppTheme.sectionTitle.copyWith(
                                  color: AppTheme.ink,
                                ),
                              )
                            : null,
                      ),
                      const SizedBox(width: 12),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              name,
                              style: AppTheme.row.copyWith(
                                fontWeight: FontWeight.w600,
                                color: AppTheme.ink,
                              ),
                              overflow: TextOverflow.ellipsis,
                            ),
                          ],
                        ),
                      ),
                      const SizedBox(width: 6),
                      const Icon(
                        Icons.chevron_right_rounded,
                        color: AppTheme.inkMuted,
                      ),
                    ],
                  ),
                ),
              ),
            );
          },
        ),
      ],
    );
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final identity = ref.watch(terminalIdentityProvider);
    final showAccountSelector =
        identity.isTeam && _cashiers.length > 1 && _selectedCashierId == null;
    final selectedCashier = _cashiers.cast<Map<String, dynamic>?>().firstWhere(
      (c) => c?['id'] == _selectedCashierId,
      orElse: () => _cashiers.isNotEmpty ? _cashiers.first : null,
    );
    final selectedNeedsPin =
        selectedCashier != null &&
        ((selectedCashier['pin_hash'] as String?) ?? '').isEmpty;
    final canGoBackToSelector =
        identity.isTeam && _cashiers.length > 1 && _selectedCashierId != null;
    return PopScope(
      canPop: !canGoBackToSelector,
      onPopInvokedWithResult: (didPop, result) {
        if (!didPop) {
          setState(() {
            _selectedCashierId = null;
            _enteredPin = '';
            _errorMessage = null;
          });
        }
      },
      child: Scaffold(
        backgroundColor: AppTheme.canvas,
        body: SafeArea(
          child: LayoutBuilder(
            builder: (context, constraints) => RefreshIndicator(
              color: AppTheme.ink,
              onRefresh: () async {
                if (identity.isTeam) {
                  await _refreshTeamStaff();
                }
              },
              child: SingleChildScrollView(
                physics: const AlwaysScrollableScrollPhysics(),
                padding: const EdgeInsets.fromLTRB(24, 16, 24, 24),
                child: ResponsiveCenter(
                  maxWidth: 480,
                  child: ConstrainedBox(
                    constraints: BoxConstraints(
                      minHeight: constraints.maxHeight > 40
                          ? constraints.maxHeight - 40
                          : 0,
                    ),
                    child: Column(
                      mainAxisAlignment: showAccountSelector
                          ? MainAxisAlignment.start
                          : MainAxisAlignment.spaceBetween,
                      children: [
                        Row(
                          mainAxisAlignment: MainAxisAlignment.end,
                          children: [
                            Flexible(
                              child: Text(
                                identity.outletLabel,
                                textAlign: TextAlign.right,
                                overflow: TextOverflow.ellipsis,
                                style: AppTheme.row.copyWith(
                                  color: AppTheme.ink,
                                ),
                              ),
                            ),
                          ],
                        ),
                        if (showAccountSelector)
                          _buildAccountSelector(l10n)
                        else ...[
                          Column(
                            children: [
                              Container(
                                width: 48,
                                height: 48,
                                decoration: BoxDecoration(
                                  color: AppTheme.fill,
                                  borderRadius: BorderRadius.circular(
                                    AppTheme.radiusMd,
                                  ),
                                  border: Border.all(color: AppTheme.border),
                                ),
                                child: const Icon(
                                  Icons.lock_outline_rounded,
                                  size: 22,
                                  color: AppTheme.ink,
                                ),
                              ),
                              const SizedBox(height: 12),
                              Text(
                                l10n.pinTitle,
                                textAlign: TextAlign.center,
                                style: AppTheme.hero.copyWith(
                                  color: AppTheme.ink,
                                ),
                              ),
                              const SizedBox(height: 4),
                              Text(
                                selectedCashier != null && identity.isTeam
                                    ? '${selectedCashier['name'] ?? 'Kasir'} · ${_roleLabel(selectedCashier['role'] as String?)}'
                                    : l10n.pinSubtitle,
                                textAlign: TextAlign.center,
                                style: AppTheme.meta.copyWith(
                                  fontWeight: FontWeight.w400,
                                  color: AppTheme.inkMuted,
                                ),
                              ),
                              const SizedBox(height: 20),
                              Semantics(
                                label: l10n.a11yPinDots(_enteredPin.length, 6),
                                child: ExcludeSemantics(
                                  child: Row(
                                    mainAxisAlignment: MainAxisAlignment.center,
                                    children: List.generate(6, (index) {
                                      final filled = index < _enteredPin.length;
                                      return Container(
                                        width: 44,
                                        height: 48,
                                        margin: const EdgeInsets.symmetric(
                                          horizontal: 4,
                                        ),
                                        alignment: Alignment.center,
                                        decoration: BoxDecoration(
                                          color: AppTheme.surface,
                                          borderRadius: BorderRadius.circular(
                                            AppTheme.radiusMd,
                                          ),
                                          border: Border.all(
                                            color: filled
                                                ? AppTheme.ink
                                                : AppTheme.border,
                                          ),
                                        ),
                                        child: filled
                                            ? Container(
                                                width: 10,
                                                height: 10,
                                                decoration: const BoxDecoration(
                                                  color: AppTheme.ink,
                                                  shape: BoxShape.circle,
                                                ),
                                              )
                                            : null,
                                      );
                                    }),
                                  ),
                                ),
                              ),
                              const SizedBox(height: 12),
                              SizedBox(
                                height: 20,
                                child: _verifying
                                    ? const CircularProgressIndicator(
                                        strokeWidth: 2,
                                        color: AppTheme.ink,
                                      )
                                    : null,
                              ),
                              if (_cashiers.isEmpty && identity.isTeam) ...[
                                const SizedBox(height: 16),
                                Container(
                                  width: 300,
                                  padding: const EdgeInsets.all(12),
                                  decoration: BoxDecoration(
                                    color: AppTheme.warnSoft,
                                    borderRadius: BorderRadius.circular(
                                      AppTheme.radiusMd,
                                    ),
                                  ),
                                  child: Column(
                                    children: [
                                      Text(
                                        'Belum ada staf di toko ini. Tambahkan kasir di Web CMS lalu tarik layar untuk memuat ulang.',
                                        textAlign: TextAlign.center,
                                        style: AppTheme.body.copyWith(
                                          color: AppTheme.warn,
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                              ] else if (selectedNeedsPin) ...[
                                const SizedBox(height: 16),
                                SizedBox(
                                  width: 300,
                                  child: ElevatedButton.icon(
                                    onPressed: () =>
                                        _openSetupPin(selectedCashier),
                                    icon: const Icon(
                                      Icons.pin_outlined,
                                      size: 18,
                                    ),
                                    label: Text(
                                      'Atur PIN Pertama Kali (${selectedCashier['name'] ?? 'Kasir'})',
                                    ),
                                  ),
                                ),
                              ],
                              if (_isLockedOut || _errorMessage != null) ...[
                                const SizedBox(height: 16),
                                Container(
                                  width: 300,
                                  padding: const EdgeInsets.all(12),
                                  decoration: BoxDecoration(
                                    color: AppTheme.warnSoft,
                                    borderRadius: BorderRadius.circular(
                                      AppTheme.radiusMd,
                                    ),
                                    border: Border.all(
                                      color: AppTheme.warn.withValues(
                                        alpha: 0.4,
                                      ),
                                    ),
                                  ),
                                  child: Column(
                                    children: [
                                      Text(
                                        _isBanned
                                            ? (_errorMessage ??
                                                  'Akun diblokir. Hubungi Owner di Web CMS.')
                                            : _isLockedOut
                                            ? 'Terkunci! Tunggu ${_remainingLockout.inMinutes}:${(_remainingLockout.inSeconds % 60).toString().padLeft(2, '0')}'
                                            : _errorMessage!,
                                        textAlign: TextAlign.center,
                                        style: AppTheme.label.copyWith(
                                          color: AppTheme.warn,
                                        ),
                                      ),
                                      if (_isLockedOut && !identity.isSolo)
                                        TextButton(
                                          onPressed: _handleManagerOverride,
                                          child: Text(
                                            'Override Owner/Manager (Online)',
                                            style: AppTheme.label.copyWith(
                                              color: AppTheme.warn,
                                            ),
                                          ),
                                        )
                                      else if (_isLockedOut && identity.isSolo)
                                        TextButton(
                                          onPressed: _handleSoloResetPin,
                                          child: Text(
                                            l10n.pinResetButton,
                                            style: AppTheme.label.copyWith(
                                              color: AppTheme.warn,
                                            ),
                                          ),
                                        ),
                                    ],
                                  ),
                                ),
                              ],
                            ],
                          ),
                          Column(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              _buildKeypad(),
                              const SizedBox(height: 16),
                              if (identity.isSolo)
                                TextButton(
                                  onPressed: _handleSoloResetPin,
                                  child: Text(
                                    l10n.pinForgotSolo,
                                    style: AppTheme.meta.copyWith(
                                      color: AppTheme.inkMuted,
                                    ),
                                  ),
                                )
                              else
                                Text(
                                  l10n.pinForgotTeam,
                                  textAlign: TextAlign.center,
                                  style: AppTheme.meta.copyWith(
                                    fontWeight: FontWeight.w400,
                                    color: AppTheme.inkMuted,
                                  ),
                                ),
                            ],
                          ),
                        ],
                      ],
                    ),
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildKeypad() {
    return SizedBox(
      width: 300,
      child: Column(
        children: [
          for (final row in [
            ['1', '2', '3'],
            ['4', '5', '6'],
            ['7', '8', '9'],
          ]) ...[
            Row(
              children: [
                for (var i = 0; i < row.length; i++) ...[
                  if (i > 0) const SizedBox(width: 8),
                  Expanded(child: _buildNumpadButton(row[i])),
                ],
              ],
            ),
            const SizedBox(height: 8),
          ],
          Row(
            children: [
              Expanded(
                child: _buildActionKey(
                  label: 'C',
                  semanticLabel: context.l10n.a11yClearPin,
                  onTap: _onClear,
                ),
              ),
              const SizedBox(width: 8),
              Expanded(child: _buildNumpadButton('0')),
              const SizedBox(width: 8),
              Expanded(
                child: _buildActionKey(
                  icon: Icons.backspace_outlined,
                  semanticLabel: context.l10n.a11yBackspacePin,
                  onTap: _onBackspace,
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }

  Widget _buildNumpadButton(String digit) {
    return _keypadButton(
      onTap: _isLockedOut ? null : () => _onKeyPress(digit),
      semanticLabel: digit,
      child: Text(
        digit,
        style: AppTheme.pageTitle.copyWith(color: AppTheme.ink),
      ),
    );
  }

  Widget _buildActionKey({
    String? label,
    IconData? icon,
    required String semanticLabel,
    required VoidCallback onTap,
  }) {
    return _keypadButton(
      onTap: _isLockedOut ? null : onTap,
      filled: false,
      semanticLabel: semanticLabel,
      child: label != null
          ? Text(
              label,
              style: AppTheme.pageTitle.copyWith(color: AppTheme.inkMuted),
            )
          : Icon(icon, color: AppTheme.ink, size: 22),
    );
  }

  Widget _keypadButton({
    required VoidCallback? onTap,
    required Widget child,
    required String semanticLabel,
    bool filled = true,
  }) {
    return Semantics(
      button: true,
      label: semanticLabel,
      excludeSemantics: true,
      child: SizedBox(
        height: 60,
        child: Material(
          color: filled ? AppTheme.surface : AppTheme.fill,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(AppTheme.radiusMd),
            side: const BorderSide(color: AppTheme.border),
          ),
          clipBehavior: Clip.antiAlias,
          child: InkWell(
            onTap: onTap,
            child: Center(child: child),
          ),
        ),
      ),
    );
  }
}

class _SoloNewPinDialog extends StatefulWidget {
  const _SoloNewPinDialog({required this.onSave});

  final Future<void> Function(String pin) onSave;

  @override
  State<_SoloNewPinDialog> createState() => _SoloNewPinDialogState();
}

class _SoloNewPinDialogState extends State<_SoloNewPinDialog> {
  final TextEditingController _pinCtrl = TextEditingController();
  final TextEditingController _confirmCtrl = TextEditingController();
  String? _error;
  bool _saving = false;

  @override
  void dispose() {
    _pinCtrl.dispose();
    _confirmCtrl.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (_saving) return;
    final pin = _pinCtrl.text.trim();
    final confirm = _confirmCtrl.text.trim();
    if (!RegExp(r'^\d{6}$').hasMatch(pin)) {
      setState(() => _error = 'PIN harus berupa tepat 6 digit angka.');
      return;
    }
    if (pin != confirm) {
      setState(() => _error = 'Konfirmasi PIN tidak cocok.');
      return;
    }
    setState(() => _saving = true);
    await widget.onSave(pin);
    if (mounted) Navigator.of(context).pop(true);
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      title: const Text('Atur PIN Baru'),
      content: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (_error != null) ...[
            Text(
              _error!,
              style: AppTheme.meta.copyWith(color: AppTheme.danger),
            ),
            const SizedBox(height: 8),
          ],
          TextField(
            controller: _pinCtrl,
            keyboardType: TextInputType.number,
            obscureText: true,
            maxLength: 6,
            enabled: !_saving,
            decoration: const InputDecoration(labelText: 'PIN Baru 6-Digit'),
          ),
          const SizedBox(height: 8),
          TextField(
            controller: _confirmCtrl,
            keyboardType: TextInputType.number,
            obscureText: true,
            maxLength: 6,
            enabled: !_saving,
            decoration: const InputDecoration(labelText: 'Konfirmasi PIN Baru'),
          ),
        ],
      ),
      actions: [
        TextButton(
          onPressed: _saving ? null : () => Navigator.of(context).pop(false),
          child: const Text('Batal'),
        ),
        ElevatedButton(
          onPressed: _saving ? null : _submit,
          child: const Text('Simpan PIN'),
        ),
      ],
    );
  }
}
