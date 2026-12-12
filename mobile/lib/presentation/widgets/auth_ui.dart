import 'package:flutter/gestures.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import '../../core/theme/app_theme.dart';
import '../../core/utils/responsive.dart';
import '../views/legal_document_view.dart';
import 'app_ui.dart';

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
    this.subtitle = '',
    required this.children,
    this.onBack,
    this.eyebrow = 'CHRYSPAR POS',
    this.sheetHeader,
  });

  final String title;
  final String subtitle;
  final List<Widget> children;
  final VoidCallback? onBack;
  final String eyebrow;
  final Widget? sheetHeader;

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppTheme.ink,
      body: SafeArea(
        bottom: false,
        child: Column(
          children: [
            Container(
              width: double.infinity,
              clipBehavior: Clip.antiAlias,
              decoration: const BoxDecoration(color: AppTheme.ink),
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
                        border: Border.all(color: const Color(0x1AF9FAFB)),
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
                        border: Border.all(color: const Color(0x1AF9FAFB)),
                      ),
                    ),
                  ),
                  Positioned(
                    left: 24,
                    bottom: 24,
                    child: Row(
                      crossAxisAlignment: CrossAxisAlignment.end,
                      children: [
                        Icon(
                          Icons.settings,
                          size: 38,
                          color: Colors.white.withValues(alpha: 0.08),
                        ),
                        Icon(
                          Icons.settings,
                          size: 24,
                          color: Colors.white.withValues(alpha: 0.08),
                        ),
                      ],
                    ),
                  ),
                  Positioned(
                    right: 20,
                    bottom: -6,
                    child: _PeekingPosTerminal(),
                  ),
                  Padding(
                    padding: const EdgeInsets.fromLTRB(20, 12, 20, 28),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        if (onBack != null)
                          IconButton(
                            onPressed: onBack,
                            padding: EdgeInsets.zero,
                            constraints: const BoxConstraints(minWidth: 40, minHeight: 40),
                            tooltip: 'Kembali',
                            icon: const Icon(Icons.arrow_back, color: Colors.white),
                          ),
                        if (eyebrow.isNotEmpty) ...[
                          Text(
                            eyebrow,
                            style: AppTheme.label.copyWith(
                              color: AppTheme.inkSubtle,
                              fontSize: 11,
                              letterSpacing: 1.0,
                            ),
                          ),
                          const SizedBox(height: 8),
                        ],
                        ConstrainedBox(
                          constraints: const BoxConstraints(maxWidth: 230),
                          child: Text(
                            title,
                            style: AppTheme.hero.copyWith(
                              color: Colors.white,
                              fontSize: 24,
                              height: 1.25,
                            ),
                          ),
                        ),
                        if (subtitle.isNotEmpty) ...[
                          const SizedBox(height: 8),
                          ConstrainedBox(
                            constraints: const BoxConstraints(maxWidth: 240),
                            child: Text(
                              subtitle,
                              style: AppTheme.meta.copyWith(color: AppTheme.inkSubtle),
                            ),
                          ),
                        ],
                      ],
                    ),
                  ),
                ],
              ),
            ),
            Expanded(
              child: Container(
                width: double.infinity,
                decoration: const BoxDecoration(
                  color: AppTheme.canvas,
                  borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
                ),
                child: SingleChildScrollView(
                  padding: const EdgeInsets.fromLTRB(20, 24, 20, 24),
                  child: ResponsiveCenter(
                    maxWidth: 520,
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        if (sheetHeader != null) ...[
                          sheetHeader!,
                          const SizedBox(height: 20),
                        ],
                        ...children,
                      ],
                    ),
                  ),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _PeekingPosTerminal extends StatelessWidget {
  @override
  Widget build(BuildContext context) {
    return SizedBox(
      width: 142,
      height: 86,
      child: Stack(
        clipBehavior: Clip.none,
        children: [
          Positioned(
            left: 8,
            top: 4,
            child: Container(
              width: 44,
              height: 44,
              padding: const EdgeInsets.all(6),
              decoration: BoxDecoration(
                color: Colors.white,
                borderRadius: BorderRadius.circular(8),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisAlignment: MainAxisAlignment.spaceEvenly,
                children: [
                  Container(height: 3, width: 24, color: AppTheme.success),
                  Container(height: 3, width: 18, color: AppTheme.border),
                  Container(height: 3, width: 22, color: AppTheme.border),
                ],
              ),
            ),
          ),
          Positioned(
            right: 0,
            top: 16,
            child: Container(
              width: 96,
              height: 60,
              padding: const EdgeInsets.all(8),
              decoration: BoxDecoration(
                color: const Color(0xFF27272A),
                borderRadius: BorderRadius.circular(12),
                border: Border.all(color: Colors.white, width: 3),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  Row(
                    children: [
                      Container(
                        width: 6,
                        height: 6,
                        decoration: const BoxDecoration(
                          color: AppTheme.success,
                          shape: BoxShape.circle,
                        ),
                      ),
                      const SizedBox(width: 6),
                      Container(
                        height: 4,
                        width: 36,
                        decoration: BoxDecoration(
                          color: Colors.white.withValues(alpha: 0.7),
                          borderRadius: BorderRadius.circular(999),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 8),
                  Container(
                    height: 6,
                    width: 60,
                    decoration: BoxDecoration(
                      color: AppTheme.success,
                      borderRadius: BorderRadius.circular(999),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ],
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
          filled: true,
          fillColor: Colors.white,
          contentPadding: const EdgeInsets.symmetric(horizontal: 20, vertical: 16),
          prefixIcon: widget.icon == null ? null : Icon(widget.icon, size: 20, color: AppTheme.inkMuted),
          suffixIcon: widget.obscure
              ? IconButton(
                  onPressed: () => setState(() => _obscured = !_obscured),
                  tooltip: _obscured ? 'Tampilkan' : 'Sembunyikan',
                  icon: Icon(
                    _obscured ? Icons.visibility_outlined : Icons.visibility_off_outlined,
                    size: 20,
                    color: AppTheme.inkMuted,
                  ),
                )
              : null,
          border: OutlineInputBorder(
            borderRadius: BorderRadius.circular(9999),
            borderSide: const BorderSide(color: Color(0x66A1A1AA)),
          ),
          enabledBorder: OutlineInputBorder(
            borderRadius: BorderRadius.circular(9999),
            borderSide: const BorderSide(color: Color(0x66A1A1AA)),
          ),
          focusedBorder: OutlineInputBorder(
            borderRadius: BorderRadius.circular(9999),
            borderSide: const BorderSide(color: AppTheme.ink, width: 1.5),
          ),
        ),
      ),
    );
  }
}

class PillActionButton extends StatelessWidget {
  const PillActionButton({
    super.key,
    required this.label,
    required this.onPressed,
    this.icon,
    this.trailingIcon,
    this.loading = false,
    this.outlined = false,
  });

  final String label;
  final VoidCallback? onPressed;
  final IconData? icon;
  final IconData? trailingIcon;
  final bool loading;
  final bool outlined;

  @override
  Widget build(BuildContext context) {
    final spinnerColor = outlined ? AppTheme.ink : Colors.white;
    final Widget child;
    if (loading && icon == null) {
      child = SizedBox(
        width: 20,
        height: 20,
        child: CircularProgressIndicator(color: spinnerColor, strokeWidth: 2),
      );
    } else if (loading) {
      child = Row(
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          SizedBox(
            width: 18,
            height: 18,
            child: CircularProgressIndicator(color: spinnerColor, strokeWidth: 2),
          ),
          const SizedBox(width: 8),
          Flexible(child: Text(label, overflow: TextOverflow.ellipsis)),
        ],
      );
    } else if (icon != null || trailingIcon != null) {
      child = Row(
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          if (icon != null) ...[Icon(icon, size: 20), const SizedBox(width: 8)],
          Flexible(child: Text(label, overflow: TextOverflow.ellipsis)),
          if (trailingIcon != null) ...[const SizedBox(width: 8), Icon(trailingIcon, size: 18)],
        ],
      );
    } else {
      child = Text(label);
    }

    final textStyle = AppTheme.label.copyWith(
      fontSize: 14,
      fontWeight: FontWeight.w600,
      letterSpacing: 0.1,
    );
    final button = outlined
        ? OutlinedButton(
            onPressed: loading ? null : onPressed,
            style: OutlinedButton.styleFrom(
              foregroundColor: AppTheme.ink,
              minimumSize: const Size.fromHeight(48),
              side: const BorderSide(color: AppTheme.inkSubtle),
              shape: const StadiumBorder(),
              textStyle: textStyle,
            ),
            child: child,
          )
        : ElevatedButton(
            onPressed: loading ? null : onPressed,
            style: ElevatedButton.styleFrom(
              backgroundColor: AppTheme.ink,
              foregroundColor: Colors.white,
              minimumSize: const Size.fromHeight(52),
              shape: const StadiumBorder(),
              textStyle: textStyle,
            ),
            child: child,
          );
    return PressableScale(
      enabled: !loading && onPressed != null,
      child: button,
    );
  }
}

class StepBackBar extends StatelessWidget {
  const StepBackBar({
    super.key,
    required this.onBack,
    this.title,
    this.stepLabel,
    this.backTooltip = 'Kembali',
    this.padding = const EdgeInsets.fromLTRB(12, 8, 12, 0),
  });

  final VoidCallback? onBack;
  final String? title;
  final String? stepLabel;
  final String backTooltip;
  final EdgeInsets padding;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: padding,
      child: Row(
        children: [
          SizedBox(
            width: 48,
            height: 48,
            child: IconButton(
              onPressed: onBack,
              icon: const Icon(Icons.arrow_back, color: AppTheme.ink),
              tooltip: backTooltip,
            ),
          ),
          if (title != null)
            Expanded(
              child: Text(
                title!,
                textAlign: TextAlign.center,
                style: AppTheme.pageTitle.copyWith(fontSize: 20, fontWeight: FontWeight.w600),
              ),
            )
          else
            const Spacer(),
          if (stepLabel != null)
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
              decoration: BoxDecoration(
                color: AppTheme.fill,
                borderRadius: BorderRadius.circular(999),
              ),
              child: Text(
                stepLabel!,
                style: AppTheme.label.copyWith(color: AppTheme.ink, fontWeight: FontWeight.w600),
              ),
            )
          else
            const SizedBox(width: 48),
        ],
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
    return PillActionButton(label: label, loading: loading, onPressed: onPressed);
  }
}

class PinBoxesField extends StatelessWidget {
  const PinBoxesField({
    super.key,
    required this.fieldKey,
    required this.controller,
    required this.focusNode,
    required this.obscure,
    required this.enabled,
    required this.onChanged,
  });

  final Key fieldKey;
  final TextEditingController controller;
  final FocusNode focusNode;
  final bool obscure;
  final bool enabled;
  final ValueChanged<String> onChanged;

  @override
  Widget build(BuildContext context) {
    final text = controller.text;
    final activeIndex = text.length.clamp(0, 5);
    return Stack(
      alignment: Alignment.center,
      children: [
        GestureDetector(
          onTap: enabled ? () => focusNode.requestFocus() : null,
          child: Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: List.generate(6, (index) {
              final hasChar = index < text.length;
              final isActive = focusNode.hasFocus && index == activeIndex;
              return Container(
                width: 46,
                height: 52,
                margin: const EdgeInsets.symmetric(horizontal: 4),
                alignment: Alignment.center,
                decoration: BoxDecoration(
                  color: AppTheme.surface,
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(
                    color: isActive ? AppTheme.ink : AppTheme.border,
                    width: isActive ? 1.5 : 1,
                  ),
                ),
                child: hasChar
                    ? (obscure
                        ? Container(
                            width: 10,
                            height: 10,
                            decoration: const BoxDecoration(
                              color: AppTheme.ink,
                              shape: BoxShape.circle,
                            ),
                          )
                        : Text(
                            text[index],
                            style: AppTheme.pageTitle.copyWith(fontSize: 18),
                          ))
                    : (isActive
                        ? Container(width: 1.5, height: 20, color: AppTheme.ink)
                        : null),
              );
            }),
          ),
        ),
        SizedBox(
          width: 320,
          height: 52,
          child: Opacity(
            opacity: 0,
            child: TextField(
              key: fieldKey,
              controller: controller,
              focusNode: focusNode,
              enabled: enabled,
              keyboardType: TextInputType.number,
              maxLength: 6,
              inputFormatters: [FilteringTextInputFormatter.digitsOnly],
              decoration: const InputDecoration(counterText: '', border: InputBorder.none),
              onChanged: onChanged,
            ),
          ),
        ),
      ],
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
      MaterialPageRoute(builder: (_) => LegalDocumentView(initialType: type)),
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
