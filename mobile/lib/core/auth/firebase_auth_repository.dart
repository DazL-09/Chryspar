import 'package:dio/dio.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:google_sign_in/google_sign_in.dart';
import '../constants/api_constants.dart';
import '../security/pin_security_service.dart';

class FirebaseAuthRepository {
  final Dio dio;
  final PinSecurityService pinSecurityService;

  FirebaseAuthRepository({
    required this.dio,
    required this.pinSecurityService,
  });

  /// Creates the Firebase account and sends the verification email.
  /// Business onboarding happens afterwards through [onboardOwner].
  Future<User?> signUpWithEmail(String email, String password) async {
    final cred = await FirebaseAuth.instance.createUserWithEmailAndPassword(
      email: email.trim(),
      password: password,
    );
    await cred.user?.sendEmailVerification();
    return cred.user;
  }

  /// Re-sends the verification email for the signed-in Firebase user.
  Future<void> sendVerificationEmail() async {
    final user = FirebaseAuth.instance.currentUser;
    if (user != null && !user.emailVerified) {
      await user.sendEmailVerification();
    }
  }

  /// Server-side profile for the signed-in owner (company, stores, MFA state).
  Future<Map<String, dynamic>> fetchMe(String serverUrl) async {
    final res = await dio.get('$serverUrl${ApiConstants.me}');
    return Map<String, dynamic>.from(res.data['data']);
  }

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

  /// Clears the owner session only (ADR-0003). Terminal data survives.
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

    await pinSecurityService.clearSessionToken();
  }
}
