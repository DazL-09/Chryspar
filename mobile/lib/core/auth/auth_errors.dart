import 'package:firebase_auth/firebase_auth.dart';

/// A sign-in/sign-up failure that already carries the sentence to show inline.
class AuthFlowException implements Exception {
  final String message;

  const AuthFlowException(this.message);

  @override
  String toString() => message;
}

/// Turns any auth failure into one inline sentence, so the forms never dead-end.
String authErrorMessage(Object error) {
  if (error is AuthFlowException) {
    return error.message;
  }
  if (error is FirebaseAuthException) {
    switch (error.code) {
      case 'wrong-password':
      case 'invalid-credential':
      case 'user-not-found':
        return 'Email atau password salah.';
      case 'email-already-in-use':
        return 'Email ini sudah terdaftar. Silakan masuk.';
      case 'invalid-email':
        return 'Format email tidak valid.';
      case 'weak-password':
        return 'Password minimal 6 karakter.';
      case 'too-many-requests':
        return 'Terlalu banyak percobaan masuk. Coba lagi beberapa saat lagi.';
      case 'network-request-failed':
        return 'Tidak dapat menghubungi layanan autentikasi. Periksa koneksi internet.';
      default:
        return error.message ?? 'Autentikasi gagal.';
    }
  }
  return 'Autentikasi gagal: $error';
}
