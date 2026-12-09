import 'dart:convert';
import 'package:bcrypt/bcrypt.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:uuid/uuid.dart';
import 'argon2id.dart';

class PinSecurityService {
  final FlutterSecureStorage? _storage;
  final Map<String, String>? _inMemory;

  static const String _keyCashiers = 'chryspar_cashiers_json';
  static const String _keyFailedAttempts = 'chryspar_failed_attempts';
  static const String _keyCooldownCount = 'chryspar_cooldown_count';
  static const String _keyLockoutUntil = 'chryspar_lockout_until';
  static const String _keyIsBanned = 'chryspar_is_banned';
  static const String _keyDeviceToken = 'chryspar_device_token';
  static const String _keyDeviceFingerprint = 'chryspar_device_fingerprint';
  static const String _keyServerUrl = 'chryspar_server_url';
  static const String _keyStoreInfo = 'chryspar_store_info';
  static const String _keyAppMode = 'chryspar_app_mode';
  static const String modeSolo = 'solo';
  static const String modeTeam = 'team';
  static const int maxFailedAttempts = 3;
  static const int maxCooldownsBeforeBan = 2;
  static const Duration lockoutDuration = Duration(minutes: 15);

  PinSecurityService({FlutterSecureStorage? storage, Map<String, String>? inMemory})
      : _storage = inMemory != null ? null : (storage ?? const FlutterSecureStorage()),
        _inMemory = inMemory;

  Future<void> _write(String key, String value) async {
    if (_inMemory != null) {
      _inMemory[key] = value;
    } else {
      await _storage!.write(key: key, value: value);
    }
  }

  Future<String?> _read(String key) async {
    if (_inMemory != null) {
      return _inMemory[key];
    }
    return await _storage!.read(key: key);
  }

  Future<void> _delete(String key) async {
    if (_inMemory != null) {
      _inMemory.remove(key);
    } else {
      await _storage!.delete(key: key);
    }
  }

  /// Save persistent device/store JWT token
  Future<void> saveDeviceToken(String token) async {
    await _write(_keyDeviceToken, token);
  }

  /// Get persistent device/store JWT token
  Future<String?> getDeviceToken() async {
    return await _read(_keyDeviceToken);
  }

  /// Get or generate a stable POS terminal fingerprint in secure storage
  Future<String> getOrCreateDeviceFingerprint() async {
    final existing = await _read(_keyDeviceFingerprint);
    if (existing != null && existing.isNotEmpty) {
      return existing;
    }
    final generated = const Uuid().v4();
    await _write(_keyDeviceFingerprint, generated);
    return generated;
  }

  /// Save configured backend base URL
  Future<void> saveServerUrl(String url) async {
    await _write(_keyServerUrl, url);
  }

  /// Get configured backend base URL
  Future<String?> getServerUrl() async {
    return await _read(_keyServerUrl);
  }

  /// Save store info
  Future<void> saveStoreInfo(Map<String, dynamic> info) async {
    await _write(_keyStoreInfo, jsonEncode(info));
  }

  /// Get store info
  Future<Map<String, dynamic>?> getStoreInfo() async {
    final raw = await _read(_keyStoreInfo);
    if (raw == null || raw.isEmpty) return null;
    try {
      return jsonDecode(raw) as Map<String, dynamic>;
    } catch (_) {
      return null;
    }
  }

  /// Persist operating mode: [modeSolo] (local-only) or [modeTeam] (paired to Web CMS).
  Future<void> saveAppMode(String mode) async {
    await _write(_keyAppMode, mode);
  }

  Future<String?> getAppMode() async {
    return await _read(_keyAppMode);
  }

  /// Hash a 6-digit POS PIN with BCrypt for local offline verification.
  String hashPin(String pin) {
    return BCrypt.hashpw(pin, BCrypt.gensalt());
  }

  /// Configure a 100% local-only Solo UMKM store and owner PIN (ADR-0004).
  Future<void> setupSoloStore({
    required String storeName,
    required String ownerName,
    required String pin,
  }) async {
    final trimmedStore = storeName.trim();
    final trimmedOwner = ownerName.trim();
    const storeId = 'solo-store';
    const companyId = 'solo-company';

    await saveAppMode(modeSolo);
    await saveStoreInfo({
      'id': storeId,
      'name': trimmedStore,
      'company_id': companyId,
      'company_name': trimmedStore,
    });
    await saveCashiers([
      {
        'id': 'solo-owner',
        'name': trimmedOwner,
        'role': 'CASHIER',
        'pin_hash': hashPin(pin),
        'failed_attempts': 0,
        'cooldown_count': 0,
        'locked_until': null,
        'is_banned': false,
        'store_id': storeId,
        'store_name': trimmedStore,
        'company_name': trimmedStore,
      },
    ]);
    await resetFailedAttempts();
  }

  /// Save active cashiers list securely for offline verification (ADR-008)
  Future<void> saveCashiers(List<Map<String, dynamic>> cashiers) async {
    final encoded = jsonEncode(cashiers);
    await _write(_keyCashiers, encoded);
  }

  /// Get active cached cashiers
  Future<List<Map<String, dynamic>>> getCashiers() async {
    final raw = await _read(_keyCashiers);
    if (raw == null || raw.isEmpty) return [];
    try {
      final List<dynamic> list = jsonDecode(raw);
      return list.map((e) => Map<String, dynamic>.from(e)).toList();
    } catch (_) {
      return [];
    }
  }

  /// Check if the terminal/account is banned (>2 cooldowns without Owner unlock)
  Future<bool> isBanned() async {
    return (await _read(_keyIsBanned)) == 'true';
  }

  /// Get current cooldown count
  Future<int> getCooldownCount() async {
    final raw = await _read(_keyCooldownCount);
    return int.tryParse(raw ?? '0') ?? 0;
  }

  /// Check if the terminal is currently locked out
  Future<bool> isLockedOut() async {
    if (await isBanned()) return true;
    final lockoutStr = await _read(_keyLockoutUntil);
    if (lockoutStr == null) return false;
    final lockoutUntil = DateTime.tryParse(lockoutStr);
    if (lockoutUntil == null) return false;

    if (DateTime.now().isBefore(lockoutUntil)) {
      return true;
    } else {
      // Cooldown expired: clear attempt/lockout timestamp but preserve cooldown_count
      await _delete(_keyFailedAttempts);
      await _delete(_keyLockoutUntil);
      return false;
    }
  }

  /// Get remaining lockout duration
  Future<Duration> getRemainingLockout() async {
    final lockoutStr = await _read(_keyLockoutUntil);
    if (lockoutStr == null) return Duration.zero;
    final lockoutUntil = DateTime.tryParse(lockoutStr);
    if (lockoutUntil == null) return Duration.zero;

    final diff = lockoutUntil.difference(DateTime.now());
    return diff.isNegative ? Duration.zero : diff;
  }

  /// Get failed attempt count
  Future<int> getFailedAttempts() async {
    final raw = await _read(_keyFailedAttempts);
    return int.tryParse(raw ?? '0') ?? 0;
  }

  /// 3-strike escalation: 3 failures -> 15-min cooldown; >2 cooldowns -> banned
  Future<int> registerFailedAttempt() async {
    final current = await getFailedAttempts();
    final next = current + 1;

    if (next >= maxFailedAttempts) {
      final cooldowns = (await getCooldownCount()) + 1;
      await _write(_keyCooldownCount, cooldowns.toString());
      await _delete(_keyFailedAttempts);

      if (cooldowns > maxCooldownsBeforeBan) {
        await _write(_keyIsBanned, 'true');
        await _delete(_keyLockoutUntil);
      } else {
        final lockoutUntil = DateTime.now().add(lockoutDuration);
        await _write(_keyLockoutUntil, lockoutUntil.toIso8601String());
      }
      return maxFailedAttempts;
    }

    await _write(_keyFailedAttempts, next.toString());
    return next;
  }

  /// Reset failed attempts, cooldown count, and ban state upon successful PIN input or Owner unlock
  Future<void> resetFailedAttempts() async {
    await _delete(_keyFailedAttempts);
    await _delete(_keyLockoutUntil);
    await _delete(_keyCooldownCount);
    await _delete(_keyIsBanned);
  }

  /// Clear only the cached session token (Firebase ID token) on sign-out.
  /// Terminal identity (fingerprint, store info, cashiers, server URL) survives,
  /// so PIN lock keeps working and sync pauses until someone signs in again.
  Future<void> clearSessionToken() async {
    await _delete(_keyDeviceToken);
  }

  /// Forget the tenant-bound caches when the terminal pairs to a different
  /// business or outlet. The terminal's own identity — fingerprint, server URL
  /// and session token — stays, because the new pairing reuses the same device.
  Future<void> clearTenantData() async {
    await _delete(_keyStoreInfo);
    await _delete(_keyCashiers);
  }

  /// Clear everything cached for this terminal on tenant switch or deactivation
  Future<void> clearTerminalData() async {
    if (_inMemory != null) {
      _inMemory.clear();
    } else {
      await _storage!.deleteAll();
    }
  }

  /// Verify 6-digit PIN against cached offline cashier records (Argon2id primary, bcrypt fallback).
  /// When [cashierId] is specified, verifies only against that selected Cashier profile.
  /// Returns the matched Cashier profile if valid, or null if invalid.
  Future<Map<String, dynamic>?> verifyPinOffline(String pin, {String? cashierId}) async {
    if (await isBanned() || await isLockedOut()) {
      return null;
    }

    final cashiers = await getCashiers();
    final candidates = cashierId != null
        ? cashiers.where((c) => c['id'] == cashierId).toList()
        : cashiers;

    for (final cashier in candidates) {
      if (cashier['is_banned'] == true) {
        continue;
      }
      final pinHash = cashier['pin_hash'] as String?;
      if (pinHash != null && pinHash.isNotEmpty) {
        try {
          bool isMatch = false;
          if (pinHash.startsWith(r'$argon2id$')) {
            isMatch = verifyArgon2idPhc(pin, pinHash);
          } else {
            isMatch = BCrypt.checkpw(pin, pinHash);
          }
          if (isMatch) {
            await resetFailedAttempts();
            return cashier;
          }
        } catch (_) {
          // Ignore malformed hash format
        }
      }
    }

    // No match -> record failure (5 attempts -> 15-minute cooldown)
    await registerFailedAttempt();
    return null;
  }
}
