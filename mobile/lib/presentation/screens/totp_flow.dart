import 'package:flutter/material.dart';
import '../../core/auth/firebase_auth_repository.dart';

/// Enrols or challenges the owner's TOTP second factor before the POS unlocks.
///
/// [mfaEnabled] false starts enrolment and shows the secret once; true only
/// asks for the current 6-digit code. Returns true when the backend accepted it.
Future<bool> completeOwnerSecondFactor({
  required BuildContext context,
  required FirebaseAuthRepository authRepo,
  required String serverUrl,
  required bool mfaEnabled,
}) async {
  String? secret;
  if (!mfaEnabled) {
    final setupData = await authRepo.setupTotpMfa(serverUrl);
    secret = setupData['secret'] as String?;
  }

  if (!context.mounted) return false;

  final codeController = TextEditingController();
  final verified = await showDialog<bool>(
    context: context,
    barrierDismissible: false,
    builder: (ctx) {
      String? dialogError;
      bool submitting = false;
      return StatefulBuilder(
        builder: (ctx, setDialogState) {
          return AlertDialog(
            title: Text(mfaEnabled ? 'Verifikasi TOTP MFA' : 'Aktifkan TOTP MFA'),
            content: SingleChildScrollView(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    mfaEnabled
                        ? 'Masukkan 6-digit kode dari aplikasi authenticator Anda.'
                        : 'Simpan secret ini di aplikasi authenticator, lalu masukkan 6-digit kodenya.',
                  ),
                  if (secret != null) ...[
                    const SizedBox(height: 10),
                    SelectableText(
                      'Secret: $secret',
                      style: const TextStyle(fontFamily: 'monospace', fontSize: 12),
                    ),
                  ],
                  const SizedBox(height: 12),
                  TextField(
                    controller: codeController,
                    keyboardType: TextInputType.number,
                    maxLength: 6,
                    autofocus: true,
                    decoration: const InputDecoration(labelText: 'Kode TOTP 6-digit'),
                  ),
                  if (dialogError != null)
                    Text(dialogError!, style: const TextStyle(color: Colors.red, fontSize: 12)),
                ],
              ),
            ),
            actions: [
              TextButton(
                onPressed: submitting ? null : () => Navigator.of(ctx).pop(false),
                child: const Text('Batal'),
              ),
              ElevatedButton(
                onPressed: submitting
                    ? null
                    : () async {
                        setDialogState(() {
                          submitting = true;
                          dialogError = null;
                        });
                        try {
                          await authRepo.verifyTotpMfa(serverUrl, codeController.text);
                          if (ctx.mounted) Navigator.of(ctx).pop(true);
                        } catch (_) {
                          setDialogState(() {
                            submitting = false;
                            dialogError = 'Kode TOTP tidak valid.';
                          });
                        }
                      },
                child: const Text('Verifikasi'),
              ),
            ],
          );
        },
      );
    },
  );
  codeController.dispose();
  return verified == true;
}
