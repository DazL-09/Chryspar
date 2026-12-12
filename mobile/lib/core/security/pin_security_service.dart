import 'dart:convert';
import 'dart:isolate';

import 'package:bcrypt/bcrypt.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:uuid/uuid.dart';

import 'argon2id.dart';
import '../utils/currency_formatter.dart';

class PinSecurityService {
  final FlutterSecureStorage? _storage;
  final Map<String, String>? _inMemory;
  final Map<String, String> _cache = {};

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
  static const String _keyLocale = 'chryspar_locale_code';
  static const String _keyCartJson = 'chryspar_cart_json';
  static const String defaultCashierScope = '__default__';
  static const String modeSolo = 'solo';
  static const String modeTeam = 'team';
  static const int maxFailedAttempts = 3;
  static const int maxCooldownsBeforeBan = 2;
  static const Duration lockoutDuration = Duration(minutes: 15);

  PinSecurityService({
    FlutterSecureStorage? storage,
    Map<String, String>? inMemory,
  }) : _storage = inMemory != null
           ? null
           : (storage ??
                 const FlutterSecureStorage(
                   aOptions: AndroidOptions(resetOnError: true),
                 )),
       _inMemory = inMemory;

  Future<void> _write(String key, String value) async {
    _cache[key] = value;
    if (_inMemory != null) {
      _inMemory[key] = value;
    } else {
      await _storage!.write(key: key, value: value);
    }
  }

  Future<String?> _read(String key) async {
    final cached = _cache[key];
    if (cached != null) return cached;
    final String? value;
    if (_inMemory != null) {
      value = _inMemory[key];
    } else {
      value = await _storage!.read(key: key);
    }
    if (value != null) _cache[key] = value;
    return value;
  }

  Future<void> _delete(String key) async {
    _cache.remove(key);
    if (_inMemory != null) {
      _inMemory.remove(key);
    } else {
      await _storage!.delete(key: key);
    }
  }

  Future<void> saveDeviceToken(String token) async {
    await _write(_keyDeviceToken, token);
  }

  Future<String?> getDeviceToken() async {
    return await _read(_keyDeviceToken);
  }

  Future<String> getOrCreateDeviceFingerprint() async {
    final existing = await _read(_keyDeviceFingerprint);
    if (existing != null && existing.isNotEmpty) {
      return existing;
    }
    final generated = const Uuid().v4();
    await _write(_keyDeviceFingerprint, generated);
    return generated;
  }

  Future<void> saveServerUrl(String url) async {
    await _write(_keyServerUrl, url);
  }

  Future<String?> getServerUrl() async {
    return await _read(_keyServerUrl);
  }

  Future<void> saveStoreInfo(Map<String, dynamic> info) async {
    await _write(_keyStoreInfo, jsonEncode(info));
  }

  Future<void> setStoreCurrencyCode(String code) async {
    final normalized = code.trim().toUpperCase();
    final info = await getStoreInfo() ?? <String, dynamic>{};
    info['currency_code'] = CurrencyFormatter.supportedCurrencies.containsKey(normalized)
        ? normalized
        : CurrencyFormatter.defaultCurrencyCode;
    await saveStoreInfo(info);
  }

  Future<Map<String, dynamic>?> getStoreInfo() async {
    final raw = await _read(_keyStoreInfo);
    if (raw == null || raw.isEmpty) return null;
    try {
      return jsonDecode(raw) as Map<String, dynamic>;
    } catch (_) {
      return null;
    }
  }

  Future<void> saveAppMode(String mode) async {
    await _write(_keyAppMode, mode);
  }

  Future<String?> getAppMode() async {
    return await _read(_keyAppMode);
  }

  Future<void> saveLocaleCode(String code) async {
    await _write(_keyLocale, code);
  }

  Future<String?> getLocaleCode() async {
    return await _read(_keyLocale);
  }

  String hashPin(String pin) {
    return BCrypt.hashpw(pin, BCrypt.gensalt());
  }

  Future<String> hashPinAsync(String pin) {
    return Isolate.run(() => BCrypt.hashpw(pin, BCrypt.gensalt()));
  }

  Future<void> setupSoloStore({
    required String storeName,
    required String ownerName,
    required String pin,
    String currencyCode = 'IDR',
  }) async {
    final trimmedStore = storeName.trim();
    final trimmedOwner = ownerName.trim();
    const storeId = 'solo-store';
    const companyId = 'solo-company';

    final soloHash = await hashPinAsync(pin);
    await saveAppMode(modeSolo);
    await saveStoreInfo({
      'id': storeId,
      'name': trimmedStore,
      'company_id': companyId,
      'company_name': trimmedStore,
      'currency_code': CurrencyFormatter.supportedCurrencies.containsKey(currencyCode.trim().toUpperCase())
          ? currencyCode.trim().toUpperCase()
          : CurrencyFormatter.defaultCurrencyCode,
    });
    await saveCashiers([
      {
        'id': 'solo-owner',
        'name': trimmedOwner,
        'role': 'OWNER',
        'pin_hash': soloHash,
        'failed_attempts': 0,
        'cooldown_count': 0,
        'locked_until': null,
        'is_banned': false,
        'store_id': storeId,
        'store_name': trimmedStore,
        'company_name': trimmedStore,
      },
    ]);
    await resetFailedAttempts(cashierId: 'solo-owner');
    await resetFailedAttempts();
  }

  Future<void> saveCashiers(
    List<Map<String, dynamic>> cashiers, {
    bool seedFromServer = false,
  }) async {
    final encoded = jsonEncode(cashiers);
    await _write(_keyCashiers, encoded);
    if (!seedFromServer) return;
    for (final c in cashiers) {
      final id = c['id'] as String?;
      if (id == null || id.isEmpty) continue;
      final failed = c['failed_attempts'];
      if (failed is num) {
        final localFailed = await getFailedAttempts(cashierId: id);
        final mergedFailed = failed.toInt() > localFailed ? failed.toInt() : localFailed;
        if (mergedFailed > 0) {
          await _write(_scopedKey(_keyFailedAttempts, id), mergedFailed.toString());
        }
      }
      final cooldowns = c['cooldown_count'];
      if (cooldowns is num) {
        final localCooldowns = await getCooldownCount(cashierId: id);
        final mergedCooldowns =
            cooldowns.toInt() > localCooldowns ? cooldowns.toInt() : localCooldowns;
        if (mergedCooldowns > 0) {
          await _write(_scopedKey(_keyCooldownCount, id), mergedCooldowns.toString());
        }
      }
      if (c.containsKey('locked_until')) {
        final lockedUntil = c['locked_until'];
        if (lockedUntil is String && lockedUntil.isNotEmpty) {
          final serverLock = DateTime.tryParse(lockedUntil);
          final localLock = await getLockoutUntil(cashierId: id);
          if (serverLock != null && (localLock == null || serverLock.isAfter(localLock))) {
            await _write(_scopedKey(_keyLockoutUntil, id), lockedUntil);
          }
        }
      }
      final banned = c['is_banned'];
      if (banned == true) {
        await _write(_scopedKey(_keyIsBanned, id), 'true');
      }
    }
  }

  Future<void> saveCartJson(String json) => _write(_keyCartJson, json);

  Future<String?> readCartJson() => _read(_keyCartJson);

  Future<void> clearCartJson() => _delete(_keyCartJson);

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

  String _scopedKey(String baseKey, String? cashierId) {
    final scope = (cashierId == null || cashierId.isEmpty)
        ? defaultCashierScope
        : cashierId;
    return '${baseKey}_$scope';
  }

  Future<bool> isBanned({String? cashierId}) async {
    return (await _read(_scopedKey(_keyIsBanned, cashierId))) == 'true';
  }

  Future<int> getCooldownCount({String? cashierId}) async {
    final raw = await _read(_scopedKey(_keyCooldownCount, cashierId));
    return int.tryParse(raw ?? '0') ?? 0;
  }

  Future<bool> isLockedOut({String? cashierId}) async {
    if (await isBanned(cashierId: cashierId)) return true;
    final lockoutStr = await _read(_scopedKey(_keyLockoutUntil, cashierId));
    if (lockoutStr == null) return false;
    final lockoutUntil = DateTime.tryParse(lockoutStr);
    if (lockoutUntil == null) return false;

    if (DateTime.now().isBefore(lockoutUntil)) {
      return true;
    } else {
      await _delete(_scopedKey(_keyFailedAttempts, cashierId));
      await _delete(_scopedKey(_keyLockoutUntil, cashierId));
      return false;
    }
  }

  Future<DateTime?> getLockoutUntil({String? cashierId}) async {
    final lockoutStr = await _read(_scopedKey(_keyLockoutUntil, cashierId));
    if (lockoutStr == null) return null;
    return DateTime.tryParse(lockoutStr);
  }

  Future<Duration> getRemainingLockout({String? cashierId}) async {
    final lockoutStr = await _read(_scopedKey(_keyLockoutUntil, cashierId));
    if (lockoutStr == null) return Duration.zero;
    final lockoutUntil = DateTime.tryParse(lockoutStr);
    if (lockoutUntil == null) return Duration.zero;

    final diff = lockoutUntil.difference(DateTime.now());
    return diff.isNegative ? Duration.zero : diff;
  }

  Future<int> getFailedAttempts({String? cashierId}) async {
    final raw = await _read(_scopedKey(_keyFailedAttempts, cashierId));
    return int.tryParse(raw ?? '0') ?? 0;
  }

  Future<int> registerFailedAttempt({
    String? cashierId,
    bool allowPermanentBan = true,
  }) async {
    final current = await getFailedAttempts(cashierId: cashierId);
    final next = current + 1;

    if (next >= maxFailedAttempts) {
      final cooldowns = (await getCooldownCount(cashierId: cashierId)) + 1;
      await _write(
        _scopedKey(_keyCooldownCount, cashierId),
        cooldowns.toString(),
      );
      await _delete(_scopedKey(_keyFailedAttempts, cashierId));

      if (allowPermanentBan && cooldowns > maxCooldownsBeforeBan) {
        await _write(_scopedKey(_keyIsBanned, cashierId), 'true');
        await _delete(_scopedKey(_keyLockoutUntil, cashierId));
      } else {
        final lockoutUntil = DateTime.now().add(lockoutDuration);
        await _write(
          _scopedKey(_keyLockoutUntil, cashierId),
          lockoutUntil.toIso8601String(),
        );
      }
      return maxFailedAttempts;
    }

    await _write(_scopedKey(_keyFailedAttempts, cashierId), next.toString());
    return next;
  }

  Future<void> resetSoloPin(String newPin) async {
    final cashiers = await getCashiers();
    if (cashiers.isEmpty) return;
    final newHash = await hashPinAsync(newPin);
    final updated = cashiers.map((c) {
      if (c['id'] == 'solo-owner' || cashiers.length == 1) {
        return {
          ...c,
          'pin_hash': newHash,
          'failed_attempts': 0,
          'cooldown_count': 0,
          'locked_until': null,
          'is_banned': false,
        };
      }
      return c;
    }).toList();
    await saveCashiers(updated);
    await resetFailedAttempts(cashierId: 'solo-owner');
    await resetFailedAttempts();
  }

  Future<void> resetFailedAttempts({String? cashierId}) async {
    await _delete(_scopedKey(_keyFailedAttempts, cashierId));
    await _delete(_scopedKey(_keyLockoutUntil, cashierId));
    await _delete(_scopedKey(_keyCooldownCount, cashierId));
    await _delete(_scopedKey(_keyIsBanned, cashierId));
  }

  Future<void> clearSessionToken() async {
    await _delete(_keyDeviceToken);
  }

  Future<void> clearTenantData() async {
    await _delete(_keyStoreInfo);
    await _delete(_keyCashiers);
    await _delete(_keyCartJson);
    await _delete('chryspar_pin_verifier_secret');
    await _delete('chryspar_pin_verifiers_json');
  }

  Future<void> clearTerminalData() async {
    _cache.clear();
    if (_inMemory != null) {
      _inMemory.clear();
    } else {
      await _storage!.deleteAll();
    }
  }

  Future<Map<String, dynamic>?> verifyPinOffline(
    String pin, {
    String? cashierId,
  }) async {
    final isSolo = (await getAppMode()) == modeSolo;
    if ((!isSolo && await isBanned(cashierId: cashierId)) ||
        await isLockedOut(cashierId: cashierId)) {
      return null;
    }

    final cashiers = await getCashiers();
    final candidates = cashierId != null
        ? cashiers.where((c) => c['id'] == cashierId).toList()
        : cashiers;

    for (final cashier in candidates) {
      final cashierEntryId = cashier['id'] as String?;
      if (!isSolo && cashierEntryId != null) {
        if (cashier['is_banned'] == true ||
            await isBanned(cashierId: cashierEntryId) ||
            await isLockedOut(cashierId: cashierEntryId)) {
          continue;
        }
      }
      final pinHash = cashier['pin_hash'] as String?;
      if (pinHash != null && pinHash.isNotEmpty) {
        try {
          bool isMatch = false;
          if (pinHash.startsWith(r'$argon2id$')) {
            isMatch = await Isolate.run(() => verifyArgon2idPhc(pin, pinHash));
          } else {
            isMatch = await Isolate.run(() => BCrypt.checkpw(pin, pinHash));
          }
          if (isMatch) {
            await resetFailedAttempts(cashierId: cashierEntryId ?? cashierId);
            return cashier;
          }
        } catch (_) {}
      }
    }

    await registerFailedAttempt(
      cashierId: cashierId,
      allowPermanentBan: !isSolo,
    );
    return null;
  }
}
