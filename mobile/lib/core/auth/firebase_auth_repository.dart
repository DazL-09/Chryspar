import 'package:dio/dio.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:google_sign_in/google_sign_in.dart';
import '../constants/api_constants.dart';
import '../security/pin_security_service.dart';
import '../../data/local/database.dart';

class FirebaseAuthRepository {
  final Dio dio;
  final PinSecurityService pinSecurityService;
  final AppDatabase database;

  FirebaseAuthRepository({
    required this.dio,
    required this.pinSecurityService,
    required this.database,
  });

  Future<User?> signInWithEmail(String email, String password) async {
    final cred = await FirebaseAuth.instance.signInWithEmailAndPassword(
      email: email.trim(),
      password: password,
    );
    final token = await cred.user?.getIdToken(true);
    if (token != null) {
      await pinSecurityService.saveDeviceToken(token);
    }
    return cred.user;
  }

  /// Native Google Sign-In (Android Credential Manager / iOS, no external browser redirect)
  Future<User?> signInWithGoogle() async {
    final googleSignIn = GoogleSignIn();
    final googleUser = await googleSignIn.signIn();
    if (googleUser == null) {
      return null;
    }

    final googleAuth = await googleUser.authentication;
    final credential = GoogleAuthProvider.credential(
      accessToken: googleAuth.accessToken,
      idToken: googleAuth.idToken,
    );

    final cred = await FirebaseAuth.instance.signInWithCredential(credential);
    final token = await cred.user?.getIdToken(true);
    if (token != null) {
      await pinSecurityService.saveDeviceToken(token);
    }
    return cred.user;
  }

  Future<Map<String, dynamic>> onboardOwner({
    required String serverUrl,
    required String companyName,
    String? storeName,
    String? name,
  }) async {
    final res = await dio.post(
      '$serverUrl${ApiConstants.onboard}',
      data: {
        'company_name': companyName,
        if (storeName != null && storeName.isNotEmpty) 'store_name': storeName,
        if (name != null && name.isNotEmpty) 'name': name,
      },
    );
    final freshToken = await FirebaseAuth.instance.currentUser?.getIdToken(true);
    if (freshToken != null) {
      await pinSecurityService.saveDeviceToken(freshToken);
    }
    return Map<String, dynamic>.from(res.data);
  }

  Future<Map<String, dynamic>> setupTotpMfa(String serverUrl) async {
    final res = await dio.post('$serverUrl${ApiConstants.mfaSetup}');
    return Map<String, dynamic>.from(res.data['data']);
  }

  Future<void> verifyTotpMfa(String serverUrl, String code) async {
    await dio.post(
      '$serverUrl${ApiConstants.mfaVerify}',
      data: {'code': code.trim()},
    );
    final freshToken = await FirebaseAuth.instance.currentUser?.getIdToken(true);
    if (freshToken != null) {
      await pinSecurityService.saveDeviceToken(freshToken);
    }
  }

  /// Secure session cleanup on logout or tenant/store switch (SPEC Section 6.5)
  Future<void> logout({String? serverUrl}) async {
    try {
      final base = serverUrl ?? ApiConstants.defaultBaseUrl;
      await dio.post('$base${ApiConstants.logout}');
    } catch (_) {
      // Best-effort server revocation
    }

    try {
      await FirebaseAuth.instance.signOut();
    } catch (_) {}

    try {
      await GoogleSignIn().signOut();
    } catch (_) {}

    await pinSecurityService.clearAll();
    await database.clearLocalSessionData();
  }
}
