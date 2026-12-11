import 'dart:async';
import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../data/local/database.dart';
import '../../data/repositories/sync_repository.dart';
import '../../core/security/biometric_auth_service.dart';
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

class TerminalIdentity {
  final String? storeId;
  final String? storeName;
  final String? companyName;
  final String? mode;

  const TerminalIdentity({this.storeId, this.storeName, this.companyName, this.mode});

  factory TerminalIdentity.fromStoreInfo(Map<String, dynamic>? info, {String? mode}) {
    return TerminalIdentity(
      storeId: info?['id'] as String?,
      storeName: info?['name'] as String?,
      companyName: info?['company_name'] as String?,
      mode: mode,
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
  TerminalIdentity build() => TerminalIdentity.fromStoreInfo(
        ref.read(initialStoreInfoProvider),
        mode: ref.read(initialAppModeProvider),
      );

  Future<void> refresh() async {
    final security = ref.read(pinSecurityProvider);
    final info = await security.getStoreInfo();
    final mode = await security.getAppMode();
    state = TerminalIdentity.fromStoreInfo(info, mode: mode);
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
