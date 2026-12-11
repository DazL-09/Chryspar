import 'package:dio/dio.dart';
import 'package:firebase_auth/firebase_auth.dart';
import '../security/pin_security_service.dart';

class AuthInterceptor extends Interceptor {
  final Dio dio;
  final PinSecurityService pinSecurityService;
  final FirebaseAuth? firebaseAuth;

  AuthInterceptor({
    required this.dio,
    required this.pinSecurityService,
    this.firebaseAuth,
  });

  FirebaseAuth? get _auth {
    if (firebaseAuth != null) return firebaseAuth;
    try {
      return FirebaseAuth.instance;
    } catch (_) {
      return null;
    }
  }

  @override
  Future<void> onRequest(
    RequestOptions options,
    RequestInterceptorHandler handler,
  ) async {
    final existingAuth = options.headers['Authorization']?.toString().trim();
    final hasExplicitAuth = options.headers.containsKey('Authorization') &&
        existingAuth != null &&
        existingAuth.isNotEmpty;

    if (!hasExplicitAuth) {
      String? token = await pinSecurityService.getDeviceToken();
      if (token == null || token.isEmpty) {
        final user = _auth?.currentUser;
        if (user != null) {
          token = await user.getIdToken(false);
        }
      }

      if (token != null && token.isNotEmpty) {
        options.headers['Authorization'] = 'Bearer $token';
      }
    }
    final deviceFingerprint = await pinSecurityService.getOrCreateDeviceFingerprint();
    options.headers['X-Device-Fingerprint'] = deviceFingerprint;
    handler.next(options);
  }

  @override
  Future<void> onError(
    DioException err,
    ErrorInterceptorHandler handler,
  ) async {
    final statusCode = err.response?.statusCode;
    final alreadyRetried = err.requestOptions.extra['retried'] == true;
    final reqAuth = err.requestOptions.headers['Authorization']?.toString() ?? '';
    final isDeviceTokenAuth = reqAuth.startsWith('Bearer chrdev_');
    final user = _auth?.currentUser;

    if (statusCode == 401 && !alreadyRetried && !isDeviceTokenAuth && user != null) {
      try {
        final freshToken = await user.getIdToken(true);
        if (freshToken != null && freshToken.isNotEmpty) {
          final opts = err.requestOptions;
          opts.extra['retried'] = true;
          opts.headers['Authorization'] = 'Bearer $freshToken';
          final response = await dio.fetch(opts);
          handler.resolve(response);
          return;
        }
      } catch (_) {
      }
    }

    handler.next(err);
  }
}
