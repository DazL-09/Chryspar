import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:chryspar_mobile/core/auth/auth_errors.dart';

FirebaseAuthException _firebase(String code) =>
    FirebaseAuthException(code: code, message: 'raw $code');

void main() {
  group('Auth failures become inline sentences (#13)', () {
    test('[T-AUTH-UI-01] Wrong password and missing account read as one message', () {
      expect(authErrorMessage(_firebase('wrong-password')), 'Email atau password salah.');
      expect(authErrorMessage(_firebase('invalid-credential')), 'Email atau password salah.');
      expect(authErrorMessage(_firebase('user-not-found')), 'Email atau password salah.');
    });

    test('[T-AUTH-UI-02] Sign-up collisions and weak input are explained', () {
      expect(authErrorMessage(_firebase('email-already-in-use')), contains('sudah terdaftar'));
      expect(authErrorMessage(_firebase('weak-password')), contains('minimal 6 karakter'));
      expect(authErrorMessage(_firebase('invalid-email')), contains('tidak valid'));
    });

    test('[T-AUTH-UI-03] A flow message (unverified email, bad TOTP) passes through', () {
      expect(
        authErrorMessage(const AuthFlowException('Email belum diverifikasi.')),
        'Email belum diverifikasi.',
      );
      expect(
        authErrorMessage(const AuthFlowException('Verifikasi TOTP dibatalkan.')),
        'Verifikasi TOTP dibatalkan.',
      );
    });
  });
}
