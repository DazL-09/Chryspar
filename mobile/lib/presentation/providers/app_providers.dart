import 'dart:async';
import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../data/local/database.dart';
import '../../data/repositories/sync_repository.dart';
import '../../core/security/biometric_auth_service.dart';
import '../../core/utils/currency_formatter.dart';
import '../../core/security/pin_security_service.dart';
import '../../core/network/auth_interceptor.dart';
import '../../core/auth/firebase_auth_repository.dart';
import '../../services/receipt_service.dart';
import '../../services/sync_worker.dart';

final databaseProvider = Provider<AppDatabase>((ref) {
  final db = AppDatabase();
  ref.onDispose(() => db.close());
  return db;
});

final pinSecurityProvider = Provider<PinSecurityService>((ref) {
  return PinSecurityService();
});

final biometricAuthProvider = Provider<BiometricAuthService>((ref) {
  return BiometricAuthService();
});

final initialStoreInfoProvider = Provider<Map<String, dynamic>?>((ref) => null);

final initialAppModeProvider = Provider<String?>((ref) => null);

final initialLocaleCodeProvider = Provider<String?>((ref) => null);

class LocaleNotifier extends Notifier<Locale> {
  @override
  Locale build() {
    final initial = ref.read(initialLocaleCodeProvider);
    if (initial == 'en') return const Locale('en');
    return const Locale('id');
  }

  Future<void> setLocale(String code) async {
    final normalized = code == 'en' ? 'en' : 'id';
    state = Locale(normalized);
    await ref.read(pinSecurityProvider).saveLocaleCode(normalized);
  }
}

final localeProvider = NotifierProvider<LocaleNotifier, Locale>(LocaleNotifier.new);

class StoreTaxRule {
  final String? id;
  final String name;
  final int rateBps;
  final String taxMode;

  const StoreTaxRule({
    this.id,
    required this.name,
    required this.rateBps,
    this.taxMode = 'EXCLUSIVE',
  });

  factory StoreTaxRule.fromJson(Map<String, dynamic> json) {
    final rawBps = json['rate_bps'];
    final parsedBps = rawBps is num ? rawBps.toInt() : int.tryParse('${rawBps ?? 0}') ?? 0;
    final rawMode = (json['tax_mode'] as String? ?? 'EXCLUSIVE').toUpperCase();
    return StoreTaxRule(
      id: json['id'] as String?,
      name: (json['name'] as String? ?? 'Pajak').trim(),
      rateBps: parsedBps.clamp(0, 10000),
      taxMode: rawMode == 'INCLUSIVE' ? 'INCLUSIVE' : 'EXCLUSIVE',
    );
  }
}

class TaxLineItem {
  final String name;
  final int rateBps;
  final String taxMode;
  final int amount;

  const TaxLineItem({
    required this.name,
    required this.rateBps,
    required this.taxMode,
    required this.amount,
  });
}

class TerminalIdentity {
  final String? storeId;
  final String? storeName;
  final String? companyName;
  final String? mode;
  final int taxRateBps;
  final String taxMode;
  final List<StoreTaxRule> taxes;
  final String currencyCode;
  final String? companyLogoUrl;

  const TerminalIdentity({
    this.storeId,
    this.storeName,
    this.companyName,
    this.mode,
    this.taxRateBps = 0,
    this.taxMode = 'EXCLUSIVE',
    this.taxes = const [],
    this.currencyCode = CurrencyFormatter.defaultCurrencyCode,
    this.companyLogoUrl,
  });

  factory TerminalIdentity.fromStoreInfo(Map<String, dynamic>? info, {String? mode}) {
    final rawBps = info?['tax_rate_bps'];
    final parsedBps = rawBps is num ? rawBps.toInt() : int.tryParse('${rawBps ?? 0}') ?? 0;
    final rawTaxMode = (info?['tax_mode'] as String? ?? 'EXCLUSIVE').toUpperCase();
    final rawTaxes = info?['taxes'];
    final parsedTaxes = rawTaxes is List
        ? rawTaxes
            .whereType<Map>()
            .map((m) => StoreTaxRule.fromJson(Map<String, dynamic>.from(m)))
            .where((t) => t.rateBps > 0)
            .toList()
        : <StoreTaxRule>[];
    final rawCurrency = (info?['currency_code'] as String?)?.trim().toUpperCase();
    final currencyCode = CurrencyFormatter.supportedCurrencies.containsKey(rawCurrency)
        ? rawCurrency!
        : CurrencyFormatter.defaultCurrencyCode;
    final rawLogoUrl = (info?['company_logo_url'] as String?)?.trim();
    final companyLogoUrl = rawLogoUrl != null && rawLogoUrl.isNotEmpty ? rawLogoUrl : null;
    return TerminalIdentity(
      storeId: info?['id'] as String?,
      storeName: info?['name'] as String?,
      companyName: info?['company_name'] as String?,
      mode: mode,
      taxRateBps: parsedBps.clamp(0, 10000),
      taxMode: rawTaxMode == 'INCLUSIVE' ? 'INCLUSIVE' : 'EXCLUSIVE',
      taxes: parsedTaxes,
      currencyCode: currencyCode,
      companyLogoUrl: companyLogoUrl,
    );
  }

  ({int subtotal, int taxAmount, int totalAmount, List<TaxLineItem> lines}) computeTax(int itemsTotal) {
    if (isSolo || itemsTotal <= 0) {
      return (subtotal: itemsTotal, taxAmount: 0, totalAmount: itemsTotal, lines: const []);
    }
    if (taxes.isNotEmpty) {
      final inclusive = taxes.where((t) => t.taxMode == 'INCLUSIVE').toList();
      final exclusive = taxes.where((t) => t.taxMode != 'INCLUSIVE').toList();
      final incRateSum = inclusive.fold<int>(0, (s, t) => s + t.rateBps);
      final dpp = incRateSum > 0 ? ((itemsTotal * 10000) / (10000 + incRateSum)).round() : itemsTotal;
      final incTotal = itemsTotal - dpp;
      final lines = <TaxLineItem>[];
      var allocated = 0;
      for (var i = 0; i < inclusive.length; i++) {
        final t = inclusive[i];
        final amt = i == inclusive.length - 1 ? incTotal - allocated : ((incTotal * t.rateBps) / incRateSum).round();
        allocated += amt;
        lines.add(TaxLineItem(name: t.name, rateBps: t.rateBps, taxMode: 'INCLUSIVE', amount: amt));
      }
      var excTotal = 0;
      for (final t in exclusive) {
        final amt = ((dpp * t.rateBps) / 10000).round();
        excTotal += amt;
        lines.add(TaxLineItem(name: t.name, rateBps: t.rateBps, taxMode: 'EXCLUSIVE', amount: amt));
      }
      return (
        subtotal: dpp,
        taxAmount: incTotal + excTotal,
        totalAmount: itemsTotal + excTotal,
        lines: lines,
      );
    }
    if (taxRateBps <= 0) {
      return (subtotal: itemsTotal, taxAmount: 0, totalAmount: itemsTotal, lines: const []);
    }
    if (taxMode == 'INCLUSIVE') {
      final subtotal = ((itemsTotal * 10000) / (10000 + taxRateBps)).round();
      final taxAmt = itemsTotal - subtotal;
      return (
        subtotal: subtotal,
        taxAmount: taxAmt,
        totalAmount: itemsTotal,
        lines: [TaxLineItem(name: 'PPN', rateBps: taxRateBps, taxMode: 'INCLUSIVE', amount: taxAmt)],
      );
    }
    final taxAmount = ((itemsTotal * taxRateBps) / 10000).round();
    return (
      subtotal: itemsTotal,
      taxAmount: taxAmount,
      totalAmount: itemsTotal + taxAmount,
      lines: [TaxLineItem(name: 'PPN', rateBps: taxRateBps, taxMode: 'EXCLUSIVE', amount: taxAmount)],
    );
  }

  bool get isPaired => (storeName ?? '').isNotEmpty;

  bool get isSolo => mode == PinSecurityService.modeSolo;

  bool get isTeam => isPaired && !isSolo;

  String get outletLabel => isPaired ? storeName! : 'Terminal belum diatur';

  String get companyLabel => (companyName ?? '').isNotEmpty ? companyName! : '-';
}

class TerminalIdentityNotifier extends Notifier<TerminalIdentity> {
  @override
  TerminalIdentity build() {
    final identity = TerminalIdentity.fromStoreInfo(
      ref.read(initialStoreInfoProvider),
      mode: ref.read(initialAppModeProvider),
    );
    CurrencyFormatter.setCurrencyCode(identity.currencyCode);
    return identity;
  }

  Future<void> refresh() async {
    final security = ref.read(pinSecurityProvider);
    final info = await security.getStoreInfo();
    final mode = await security.getAppMode();
    state = TerminalIdentity.fromStoreInfo(info, mode: mode);
    CurrencyFormatter.setCurrencyCode(state.currencyCode);
  }
}

final terminalIdentityProvider =
    NotifierProvider<TerminalIdentityNotifier, TerminalIdentity>(TerminalIdentityNotifier.new);

final dioProvider = Provider<Dio>((ref) {
  final dio = Dio(
    BaseOptions(
      connectTimeout: const Duration(seconds: 15),
      sendTimeout: const Duration(seconds: 15),
      receiveTimeout: const Duration(seconds: 30),
    ),
  );
  final pinSecurity = ref.watch(pinSecurityProvider);
  dio.interceptors.add(AuthInterceptor(dio: dio, pinSecurityService: pinSecurity));
  return dio;
});

final firebaseAuthRepositoryProvider = Provider<FirebaseAuthRepository>((ref) {
  final dio = ref.watch(dioProvider);
  final pinSecurity = ref.watch(pinSecurityProvider);
  return FirebaseAuthRepository(
    dio: dio,
    pinSecurityService: pinSecurity,
  );
});

final syncRepositoryProvider = Provider<SyncRepository>((ref) {
  final db = ref.watch(databaseProvider);
  final dio = ref.watch(dioProvider);
  return SyncRepository(database: db, client: dio);
});

final catalogRepositoryProvider = Provider<SyncRepository>((ref) {
  return ref.watch(syncRepositoryProvider);
});

final orderRepositoryProvider = Provider<SyncRepository>((ref) {
  return ref.watch(syncRepositoryProvider);
});

final shiftRepositoryProvider = Provider<SyncRepository>((ref) {
  return ref.watch(syncRepositoryProvider);
});

final historyRepositoryProvider = Provider<SyncRepository>((ref) {
  return ref.watch(syncRepositoryProvider);
});

final qrisProofRepositoryProvider = Provider<SyncRepository>((ref) {
  return ref.watch(syncRepositoryProvider);
});

final allOrdersProvider = StreamProvider<List<LocalOrder>>((ref) {
  return ref.watch(databaseProvider).watchOrders();
});

final pendingOutboxProvider = StreamProvider<List<SyncOutboxData>>((ref) {
  final db = ref.watch(databaseProvider);
  return (db.select(db.syncOutbox)
        ..where((tbl) => tbl.status.equals('PENDING')))
      .watch();
});

class InitialSyncNotifier extends Notifier<bool> {
  @override
  bool build() => false;

  void setSyncing(bool value) => state = value;
}

final initialSyncInProgressProvider =
    NotifierProvider<InitialSyncNotifier, bool>(InitialSyncNotifier.new);

final deviceFingerprintProvider = FutureProvider<String>((ref) {
  return ref.watch(pinSecurityProvider).getOrCreateDeviceFingerprint();
});

final receiptServiceProvider = Provider<ReceiptService>((ref) {
  return ReceiptService();
});

final syncWorkerProvider = Provider<SyncWorker>((ref) {
  final db = ref.watch(databaseProvider);
  final syncRepo = ref.watch(syncRepositoryProvider);
  final pinSecurity = ref.watch(pinSecurityProvider);

  final worker = SyncWorker(
    database: db,
    syncRepository: syncRepo,
    tokenProvider: () async {
      final cashier = ref.read(cashierProvider);
      if (cashier.token != null && cashier.token!.isNotEmpty) {
        return cashier.token;
      }
      return pinSecurity.getDeviceToken();
    },
  );
  worker.start();
  ref.onDispose(() {
    worker.dispose();
  });
  return worker;
});

class CashierState {
  final String? id;
  final String? name;
  final String? role;
  final String? storeId;
  final String? storeName;
  final String? companyName;
  final String? token;
  final bool isAuthenticated;

  const CashierState({
    this.id,
    this.name,
    this.role,
    this.storeId,
    this.storeName,
    this.companyName,
    this.token,
    this.isAuthenticated = false,
  });

  CashierState copyWith({
    String? id,
    String? name,
    String? role,
    String? storeId,
    String? storeName,
    String? companyName,
    String? token,
    bool? isAuthenticated,
  }) {
    return CashierState(
      id: id ?? this.id,
      name: name ?? this.name,
      role: role ?? this.role,
      storeId: storeId ?? this.storeId,
      storeName: storeName ?? this.storeName,
      companyName: companyName ?? this.companyName,
      token: token ?? this.token,
      isAuthenticated: isAuthenticated ?? this.isAuthenticated,
    );
  }
}

class CashierNotifier extends Notifier<CashierState> {
  @override
  CashierState build() => const CashierState();

  void setLoggedInCashier({
    required String id,
    required String name,
    required String role,
    required String storeId,
    required String storeName,
    required String companyName,
    String? token,
  }) {
    state = CashierState(
      id: id,
      name: name,
      role: role,
      storeId: storeId,
      storeName: storeName,
      companyName: companyName,
      token: token,
      isAuthenticated: true,
    );
  }

  void logout() {
    state = const CashierState();
  }
}

final cashierProvider = NotifierProvider<CashierNotifier, CashierState>(CashierNotifier.new);

class ActiveShiftNotifier extends Notifier<LocalShift?> {
  @override
  LocalShift? build() {
    _loadActive();
    return null;
  }

  Future<void> _loadActive() async {
    final db = ref.read(databaseProvider);
    state = await db.getActiveShift();
  }

  Future<void> refreshActiveShift() async {
    final db = ref.read(databaseProvider);
    state = await db.getActiveShift();
  }
}

final activeShiftProvider = NotifierProvider<ActiveShiftNotifier, LocalShift?>(ActiveShiftNotifier.new);

class CartItem {
  final LocalProduct product;
  final int quantity;

  CartItem({required this.product, required this.quantity});

  BigInt get subtotal => product.sellingPrice * BigInt.from(quantity);

  CartItem copyWith({int? quantity}) {
    return CartItem(
      product: product,
      quantity: quantity ?? this.quantity,
    );
  }
}

class CartNotifier extends Notifier<Map<String, CartItem>> {
  @override
  Map<String, CartItem> build() {
    _restore();
    return {};
  }

  Future<void> _restore() async {
    try {
      final raw = await ref.read(pinSecurityProvider).readCartJson();
      if (raw == null || raw.isEmpty || state.isNotEmpty) return;
      final decoded = jsonDecode(raw) as Map<String, dynamic>;
      final items = (decoded['items'] as List<dynamic>? ?? const []);
      final restored = <String, CartItem>{};
      for (final entry in items) {
        if (entry is! Map) continue;
        final map = Map<String, dynamic>.from(entry);
        final id = map['id'] as String?;
        if (id == null || id.isEmpty) continue;
        final product = LocalProduct(
          id: id,
          name: map['name'] as String? ?? 'Produk',
          barcode: map['barcode'] as String?,
          sellingPrice: BigInt.tryParse(map['selling_price']?.toString() ?? '0') ?? BigInt.zero,
          categoryName: map['category_name'] as String?,
          currentStock: (map['current_stock'] as num?)?.toInt() ?? 0,
          imageUrl: map['image_url'] as String?,
          isActive: map['is_active'] as bool? ?? true,
        );
        final quantity = (map['quantity'] as num?)?.toInt() ?? 0;
        if (quantity > 0) {
          restored[product.id] = CartItem(product: product, quantity: quantity);
        }
      }
      if (restored.isNotEmpty && state.isEmpty) {
        state = restored;
      }
    } catch (_) {}
  }

  void _persist() {
    final payload = {
      'items': state.values
          .map(
            (item) => {
              'id': item.product.id,
              'name': item.product.name,
              'barcode': item.product.barcode,
              'selling_price': item.product.sellingPrice.toString(),
              'category_name': item.product.categoryName,
              'current_stock': item.product.currentStock,
              'image_url': item.product.imageUrl,
              'is_active': item.product.isActive,
              'quantity': item.quantity,
            },
          )
          .toList(),
    };
    unawaited(ref.read(pinSecurityProvider).saveCartJson(jsonEncode(payload)));
  }

  void addProduct(LocalProduct product) {
    final current = state[product.id];
    if (current == null) {
      state = {...state, product.id: CartItem(product: product, quantity: 1)};
    } else {
      state = {
        ...state,
        product.id: current.copyWith(quantity: current.quantity + 1),
      };
    }
    _persist();
  }

  void updateQuantity(String productId, int quantity) {
    if (quantity <= 0) {
      final copy = Map<String, CartItem>.from(state);
      copy.remove(productId);
      state = copy;
    } else {
      final current = state[productId];
      if (current != null) {
        state = {
          ...state,
          productId: current.copyWith(quantity: quantity),
        };
      }
    }
    _persist();
  }

  void clear() {
    state = {};
    unawaited(ref.read(pinSecurityProvider).clearCartJson());
  }

  BigInt get totalAmount {
    var total = BigInt.zero;
    for (final item in state.values) {
      total += item.subtotal;
    }
    return total;
  }
}

final cartProvider = NotifierProvider<CartNotifier, Map<String, CartItem>>(CartNotifier.new);
