import 'package:flutter/gestures.dart';
import 'package:flutter/material.dart';
import '../../core/theme/app_theme.dart';
import '../screens/legal_document_screen.dart';

Route<T> smoothRoute<T>(Widget page) {
  return PageRouteBuilder<T>(
    transitionDuration: const Duration(milliseconds: 360),
    reverseTransitionDuration: const Duration(milliseconds: 280),
    pageBuilder: (_, _, _) => page,
    transitionsBuilder: (_, animation, _, child) {
      final curved = CurvedAnimation(
        parent: animation,
        curve: Curves.easeOutCubic,
        reverseCurve: Curves.easeInCubic,
      );
      return FadeTransition(
        opacity: curved,
        child: SlideTransition(
          position: Tween<Offset>(
            begin: const Offset(0, 0.03),
            end: Offset.zero,
          ).animate(curved),
          child: child,
        ),
      );
    },
  );
}

class AuthScaffold extends StatelessWidget {
  const AuthScaffold({
    super.key,
    required this.title,
    required this.subtitle,
    required this.children,
    this.onBack,
  });

  final String title;
  final String subtitle;
  final List<Widget> children;
  final VoidCallback? onBack;

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppTheme.canvas,
      body: SafeArea(
        child: Column(
          children: [
            Container(
              width: double.infinity,
              clipBehavior: Clip.antiAlias,
              decoration: const BoxDecoration(
                color: AppTheme.ink,
                borderRadius: BorderRadius.vertical(bottom: Radius.circular(AppTheme.radiusSheet)),
              ),
              child: Stack(
                children: [
                  Positioned(
                    right: -40,
                    top: -40,
                    child: Container(
                      width: 176,
                      height: 176,
                      decoration: BoxDecoration(
                        shape: BoxShape.circle,
                        border: Border.all(
                          color: const Color(0x1AF9FAFB),
                        ),
                      ),
                    ),
                  ),
                  Positioned(
                    right: -16,
                    top: 64,
                    child: Container(
                      width: 112,
                      height: 112,
                      decoration: BoxDecoration(
                        shape: BoxShape.circle,
                        border: Border.all(
                          color: const Color(0x1AF9FAFB),
                        ),
                      ),
                    ),
                  ),
                  Padding(
                    padding: const EdgeInsets.fromLTRB(16, 8, 16, 32),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            SizedBox(
                              height: 40,
                              child: onBack == null
                                  ? null
                                  : IconButton(
                                      onPressed: onBack,
                                      tooltip: 'Kembali',
                                      icon: const Icon(Icons.arrow_back, color: Colors.white),
                                    ),
                            ),
                            ClipRRect(
                              borderRadius: BorderRadius.circular(10),
                              child: Image.asset(
                                'assets/images/chryspar_logo.png',
                                width: 40,
                                height: 40,
                                fit: BoxFit.contain,
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 12),
                        Text(title, style: AppTheme.pageTitle.copyWith(color: Colors.white)),
                        const SizedBox(height: 6),
                        Text(subtitle, style: AppTheme.meta.copyWith(color: AppTheme.inkSubtle)),
                      ],
                    ),
                  ),
                ],
              ),
            ),
            Expanded(
              child: SingleChildScrollView(
                padding: const EdgeInsets.all(16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: children,
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class AuthErrorBanner extends StatelessWidget {
  const AuthErrorBanner({super.key, required this.message});

  final String message;

  @override
  Widget build(BuildContext context) {
    return _AuthBanner(
      message: message,
      foreground: AppTheme.danger,
      background: AppTheme.dangerSoft,
    );
  }
}

class AuthInfoBanner extends StatelessWidget {
  const AuthInfoBanner({super.key, required this.message});

  final String message;

  @override
  Widget build(BuildContext context) {
    return _AuthBanner(
      message: message,
      foreground: AppTheme.success,
      background: AppTheme.successSoft,
    );
  }
}

class _AuthBanner extends StatelessWidget {
  const _AuthBanner({
    required this.message,
    required this.foreground,
    required this.background,
  });

  final String message;
  final Color foreground;
  final Color background;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: background,
        borderRadius: BorderRadius.circular(AppTheme.radiusMd),
        border: Border.all(color: foreground.withValues(alpha: 0.4)),
      ),
      child: Text(message, style: AppTheme.label.copyWith(color: foreground)),
    );
  }
}

class AuthField extends StatefulWidget {
  const AuthField({
    super.key,
    required this.controller,
    required this.label,
    this.icon,
    this.obscure = false,
    this.keyboardType,
    this.autofillHints,
    this.enabled = true,
    this.onSubmitted,
  });

  final TextEditingController controller;
  final String label;
  final IconData? icon;
  final bool obscure;
  final TextInputType? keyboardType;
  final Iterable<String>? autofillHints;
  final bool enabled;
  final ValueChanged<String>? onSubmitted;

  @override
  State<AuthField> createState() => _AuthFieldState();
}

class _AuthFieldState extends State<AuthField> {
  late bool _obscured = widget.obscure;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: TextField(
        controller: widget.controller,
        obscureText: widget.obscure ? _obscured : false,
        enabled: widget.enabled,
        keyboardType: widget.keyboardType,
        autofillHints: widget.autofillHints,
        onSubmitted: widget.onSubmitted,
        decoration: InputDecoration(
          labelText: widget.label,
          prefixIcon: widget.icon == null ? null : Icon(widget.icon, size: 20),
          suffixIcon: widget.obscure
              ? IconButton(
                  onPressed: () => setState(() => _obscured = !_obscured),
                  tooltip: _obscured ? 'Tampilkan' : 'Sembunyikan',
                  icon: Icon(
                    _obscured ? Icons.visibility_outlined : Icons.visibility_off_outlined,
                    size: 20,
                  ),
                )
              : null,
          border: OutlineInputBorder(borderRadius: BorderRadius.circular(AppTheme.radiusMd)),
        ),
      ),
    );
  }
}

class AuthSubmitButton extends StatelessWidget {
  const AuthSubmitButton({
    super.key,
    required this.label,
    required this.loading,
    required this.onPressed,
  });

  final String label;
  final bool loading;
  final VoidCallback? onPressed;

  @override
  Widget build(BuildContext context) {
    return ElevatedButton(
      onPressed: loading ? null : onPressed,
      child: loading
          ? const SizedBox(
              width: 20,
              height: 20,
              child: CircularProgressIndicator(color: Colors.white, strokeWidth: 2),
            )
          : Text(label),
    );
  }
}

class LegalConsentNotice extends StatefulWidget {
  const LegalConsentNotice({super.key});

  @override
  State<LegalConsentNotice> createState() => _LegalConsentNoticeState();
}

class _LegalConsentNoticeState extends State<LegalConsentNotice> {
  late final TapGestureRecognizer _termsRecognizer;
  late final TapGestureRecognizer _privacyRecognizer;

  @override
  void initState() {
    super.initState();
    _termsRecognizer = TapGestureRecognizer()
      ..onTap = () => _openLegal(LegalDocumentType.terms);
    _privacyRecognizer = TapGestureRecognizer()
      ..onTap = () => _openLegal(LegalDocumentType.privacy);
  }

  @override
  void dispose() {
    _termsRecognizer.dispose();
    _privacyRecognizer.dispose();
    super.dispose();
  }

  void _openLegal(LegalDocumentType type) {
    Navigator.of(context).push(
      MaterialPageRoute(builder: (_) => LegalDocumentScreen(initialType: type)),
    );
  }

  @override
  Widget build(BuildContext context) {
    final linkStyle = AppTheme.meta.copyWith(
      color: AppTheme.success,
      fontWeight: FontWeight.w600,
      decoration: TextDecoration.underline,
    );

    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 8),
      child: Text.rich(
        TextSpan(
          style: AppTheme.meta,
          children: [
            const TextSpan(text: 'Dengan melanjutkan, Anda menyetujui '),
            TextSpan(
              text: 'Syarat & Ketentuan',
              style: linkStyle,
              recognizer: _termsRecognizer,
            ),
            const TextSpan(text: ' dan '),
            TextSpan(
              text: 'Kebijakan Privasi',
              style: linkStyle,
              recognizer: _privacyRecognizer,
            ),
            const TextSpan(text: ' Chryspar.'),
          ],
        ),
        textAlign: TextAlign.center,
      ),
    );
  }
}
