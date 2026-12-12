import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/l10n/l10n_ext.dart';
import '../../core/theme/app_theme.dart';
import '../providers/app_providers.dart';
import 'app_ui.dart';
import 'auth_ui.dart';

Future<Map<String, dynamic>?> showCashierPinSelection(BuildContext context) {
  return showAdaptiveSheet<Map<String, dynamic>>(
    context: context,
    builder: (_) => const CashierPinDialog(),
  );
}

class CashierPinDialog extends StatefulWidget {
  const CashierPinDialog({super.key});

  @override
  State<CashierPinDialog> createState() => _CashierPinDialogState();
}

class _CashierPinDialogState extends State<CashierPinDialog> {
  final GlobalKey<CashierPinFormState> _formKey =
      GlobalKey<CashierPinFormState>();

  Future<void> _verifyAndPop() async {
    final verified = await _formKey.currentState?.verify();
    if (verified != null && mounted) {
      Navigator.of(context).pop(verified);
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final formState = _formKey.currentState;
    return Padding(
      padding: EdgeInsets.fromLTRB(
        20,
        20,
        20,
        MediaQuery.of(context).viewInsets.bottom + 20,
      ),
      child: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            AdaptiveSheetHeader(
              icon: Icons.person_outline_rounded,
              title: l10n.cashierSelectTitle,
              iconColor: AppTheme.ink,
              iconBgColor: AppTheme.fill,
            ),
            const SizedBox(height: 16),
            CashierPinForm(
              key: _formKey,
              onChanged: () {
                if (mounted) setState(() {});
              },
            ),
            const SizedBox(height: 16),
            Row(
              children: [
                Expanded(
                  child: TextButton(
                    onPressed: (formState?.verifying ?? false)
                        ? null
                        : () => Navigator.of(context).pop(),
                    child: Text(l10n.commonCancel),
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: FilledButton(
                    onPressed: (formState?.canVerify ?? false)
                        ? _verifyAndPop
                        : null,
                    child: Text(
                      (formState?.verifying ?? false)
                          ? l10n.cashierVerifying
                          : l10n.cashierVerifyPin,
                    ),
                  ),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}

class CashierPinForm extends ConsumerStatefulWidget {
  const CashierPinForm({super.key, this.onChanged, this.onlyCashierId});

  final VoidCallback? onChanged;
  final String? onlyCashierId;

  @override
  ConsumerState<CashierPinForm> createState() => CashierPinFormState();
}

String _cashierInitials(String name) {
  final parts = name
      .trim()
      .split(RegExp(r'\s+'))
      .where((e) => e.isNotEmpty)
      .toList();
  if (parts.isEmpty) return '?';
  if (parts.length == 1) {
    return parts[0].substring(0, parts[0].length >= 2 ? 2 : 1).toUpperCase();
  }
  return '${parts[0][0]}${parts[1][0]}'.toUpperCase();
}

class CashierPinFormState extends ConsumerState<CashierPinForm> {
  final TextEditingController _pinController = TextEditingController();
  final FocusNode _pinFocus = FocusNode();
  List<Map<String, dynamic>> _cashiers = [];
  String? _selectedId;
  bool _loading = true;
  bool _verifying = false;
  String? _error;

  bool get canVerify =>
      _selectedId != null &&
      _pinController.text.trim().length == 6 &&
      !_verifying &&
      !_loading &&
      _cashiers.isNotEmpty;

  bool get verifying => _verifying;

  void _notify() => widget.onChanged?.call();

  @override
  void initState() {
    super.initState();
    _loadCashiers();
  }

  @override
  void dispose() {
    _pinController.dispose();
    _pinFocus.dispose();
    super.dispose();
  }

  Future<void> _loadCashiers() async {
    final cashiers = await ref.read(pinSecurityProvider).getCashiers();
    final eligibleAll = cashiers.where((c) {
      final hash = c['pin_hash'] as String?;
      return c['id'] is String &&
          hash != null &&
          hash.isNotEmpty &&
          c['is_banned'] != true;
    }).toList();
    final eligible = widget.onlyCashierId != null
        ? eligibleAll.where((c) => c['id'] == widget.onlyCashierId).toList()
        : eligibleAll;
    if (!mounted) return;
    setState(() {
      _cashiers = eligible;
      _selectedId = eligible.length == 1
          ? eligible.first['id'] as String
          : null;
      _loading = false;
    });
    _notify();
  }

  Future<Map<String, dynamic>?> verify() async {
    final l10n = context.l10n;
    final selected = _selectedId;
    final pin = _pinController.text.trim();
    if (selected == null || !RegExp(r'^\d{6}$').hasMatch(pin) || _verifying) {
      return null;
    }
    setState(() {
      _verifying = true;
      _error = null;
    });
    _notify();
    final security = ref.read(pinSecurityProvider);
    final verified = await security.verifyPinOffline(pin, cashierId: selected);
    if (!mounted) return null;
    if (verified == null) {
      setState(() {
        _verifying = false;
        _pinController.clear();
        _error = l10n.cashierPinWrongError;
      });
      _notify();
      return null;
    }
    final identity = ref.read(terminalIdentityProvider);
    ref
        .read(cashierProvider.notifier)
        .setLoggedInCashier(
          id: selected,
          name: (verified['name'] as String?) ?? l10n.navCashier,
          role: (verified['role'] as String?) ?? 'CASHIER',
          storeId: (verified['store_id'] as String?) ?? identity.storeId ?? '',
          storeName:
              (verified['store_name'] as String?) ?? identity.storeName ?? '',
          companyName:
              (verified['company_name'] as String?) ??
              identity.companyName ??
              '',
          token: await security.getDeviceToken(),
        );
    if (!mounted) return null;
    setState(() => _verifying = false);
    _notify();
    return verified;
  }

  Widget _buildCashierCard(Map<String, dynamic> cashier) {
    final l10n = context.l10n;
    final id = cashier['id'] as String;
    final selected = id == _selectedId;
    final name = (cashier['name'] as String?) ?? l10n.navCashier;
    return Material(
      color: selected ? const Color(0xFFF0FDFA) : Colors.white,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(12),
        side: BorderSide(
          color: selected ? const Color(0xFF0F766E) : const Color(0xFFE2E8F0),
          width: selected ? 1.5 : 1,
        ),
      ),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: _verifying
            ? null
            : () {
                setState(() {
                  _selectedId = id;
                  _error = null;
                });
                _notify();
              },
        child: Padding(
          padding: const EdgeInsets.all(14),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  Container(
                    width: 32,
                    height: 32,
                    alignment: Alignment.center,
                    decoration: BoxDecoration(
                      color: selected
                          ? const Color(0xFFCCFBF1)
                          : const Color(0xFFF1F5F9),
                      shape: BoxShape.circle,
                    ),
                    child: Text(
                      _cashierInitials(name),
                      style: TextStyle(
                        fontSize: 12,
                        fontWeight: FontWeight.w700,
                        color: selected
                            ? const Color(0xFF115E59)
                            : const Color(0xFF475569),
                      ),
                    ),
                  ),
                  const Spacer(),
                  selected
                      ? const Icon(
                          Icons.check_circle,
                          size: 18,
                          color: Color(0xFF0F766E),
                        )
                      : Container(
                          width: 18,
                          height: 18,
                          decoration: BoxDecoration(
                            shape: BoxShape.circle,
                            border: Border.all(
                              color: const Color(0xFFCBD5E1),
                              width: 1.5,
                            ),
                          ),
                        ),
                ],
              ),
              const SizedBox(height: 8),
              Text(
                name,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: const TextStyle(
                  fontSize: 15,
                  fontWeight: FontWeight.w600,
                  color: Color(0xFF0F172A),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    return Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (_loading)
          const Padding(
            padding: EdgeInsets.symmetric(vertical: 24),
            child: Center(child: CircularProgressIndicator()),
          )
        else if (_cashiers.isEmpty)
          Text(l10n.cashierEmptyPin, style: AppTheme.body)
        else ...[
          for (var i = 0; i < _cashiers.length; i += 2) ...[
            if (i > 0) const SizedBox(height: 12),
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Expanded(child: _buildCashierCard(_cashiers[i])),
                const SizedBox(width: 12),
                Expanded(
                  child: i + 1 < _cashiers.length
                      ? _buildCashierCard(_cashiers[i + 1])
                      : const SizedBox(),
                ),
              ],
            ),
          ],
          if (_selectedId != null) ...[
            const SizedBox(height: 12),
            Text(
              l10n.cashierPinLabel,
              style: const TextStyle(
                fontWeight: FontWeight.bold,
                color: AppTheme.slateDark,
              ),
            ),
            const SizedBox(height: 8),
            if (_error != null) ...[
              AuthErrorBanner(message: _error!),
              const SizedBox(height: 8),
            ],
            PinBoxesField(
              fieldKey: const Key('cashierPinField'),
              controller: _pinController,
              focusNode: _pinFocus,
              obscure: true,
              enabled: !_verifying,
              onChanged: (_) {
                setState(() {});
                _notify();
              },
            ),
          ],
        ],
      ],
    );
  }
}
