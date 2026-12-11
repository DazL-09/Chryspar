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

class CashierPinDialog extends ConsumerStatefulWidget {
  const CashierPinDialog({super.key});

  @override
  ConsumerState<CashierPinDialog> createState() => _CashierPinDialogState();
}

class _CashierPinDialogState extends ConsumerState<CashierPinDialog> {
  final TextEditingController _pinController = TextEditingController();
  final FocusNode _pinFocus = FocusNode();
  List<Map<String, dynamic>> _cashiers = [];
  String? _selectedId;
  bool _loading = true;
  bool _verifying = false;
  String? _error;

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
    final eligible = cashiers.where((c) {
      final hash = c['pin_hash'] as String?;
      return c['id'] is String && hash != null && hash.isNotEmpty && c['is_banned'] != true;
    }).toList();
    if (!mounted) return;
    setState(() {
      _cashiers = eligible;
      _selectedId = eligible.length == 1 ? eligible.first['id'] as String : null;
      _loading = false;
    });
  }

  Future<void> _verify() async {
    final l10n = context.l10n;
    final selected = _selectedId;
    final pin = _pinController.text.trim();
    if (selected == null || !RegExp(r'^\d{6}$').hasMatch(pin) || _verifying) {
      return;
    }
    setState(() {
      _verifying = true;
      _error = null;
    });
    final security = ref.read(pinSecurityProvider);
    final verified = await security.verifyPinOffline(pin, cashierId: selected);
    if (!mounted) return;
    if (verified == null) {
      setState(() {
        _verifying = false;
        _pinController.clear();
        _error = l10n.cashierPinWrongError;
      });
      return;
    }
    final identity = ref.read(terminalIdentityProvider);
    ref.read(cashierProvider.notifier).setLoggedInCashier(
          id: selected,
          name: (verified['name'] as String?) ?? l10n.navCashier,
          role: (verified['role'] as String?) ?? 'CASHIER',
          storeId: (verified['store_id'] as String?) ?? identity.storeId ?? '',
          storeName: (verified['store_name'] as String?) ?? identity.storeName ?? '',
          companyName: (verified['company_name'] as String?) ?? identity.companyName ?? '',
          token: await security.getDeviceToken(),
        );
    if (!mounted) return;
    Navigator.of(context).pop(verified);
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final pinReady = _pinController.text.trim().length == 6;
    return Padding(
      padding: EdgeInsets.fromLTRB(20, 20, 20, MediaQuery.of(context).viewInsets.bottom + 20),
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
            if (_loading)
              const Padding(
                padding: EdgeInsets.symmetric(vertical: 24),
                child: Center(child: CircularProgressIndicator()),
              )
            else if (_cashiers.isEmpty)
              Text(l10n.cashierEmptyPin, style: AppTheme.body)
            else ...[
              GridView.builder(
                shrinkWrap: true,
                physics: const NeverScrollableScrollPhysics(),
                gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
                  crossAxisCount: 2,
                  mainAxisExtent: 88,
                  crossAxisSpacing: 12,
                  mainAxisSpacing: 12,
                ),
                itemCount: _cashiers.length,
                itemBuilder: (_, index) {
                  final cashier = _cashiers[index];
                  final id = cashier['id'] as String;
                  final selected = id == _selectedId;
                  return Material(
                    color: AppTheme.surface,
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(12),
                      side: BorderSide(
                        color: selected ? AppTheme.ink : AppTheme.border,
                        width: selected ? 1.5 : 1,
                      ),
                    ),
                    clipBehavior: Clip.antiAlias,
                    child: InkWell(
                      onTap: _verifying
                          ? null
                          : () => setState(() {
                                _selectedId = id;
                                _error = null;
                              }),
                      child: Padding(
                        padding: const EdgeInsets.all(12),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Row(
                              children: [
                                Expanded(
                                  child: Text(
                                    (cashier['name'] as String?) ?? l10n.navCashier,
                                    maxLines: 2,
                                    overflow: TextOverflow.ellipsis,
                                    style: AppTheme.row,
                                  ),
                                ),
                                if (selected) const Icon(Icons.check_circle, size: 18, color: AppTheme.ink),
                              ],
                            ),
                            const SizedBox(height: 6),
                            Text(
                              (cashier['role'] as String?) ?? '',
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: AppTheme.meta,
                            ),
                          ],
                        ),
                      ),
                    ),
                  );
                },
              ),
              const SizedBox(height: 12),
              Text(
                l10n.cashierPinLabel,
                style: const TextStyle(fontWeight: FontWeight.bold, color: AppTheme.slateDark),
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
                onChanged: (_) => setState(() {}),
              ),
            ],
            const SizedBox(height: 16),
            Row(
              children: [
                Expanded(
                  child: TextButton(
                    onPressed: _verifying ? null : () => Navigator.of(context).pop(),
                    child: Text(l10n.commonCancel),
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: FilledButton(
                    onPressed: (_verifying || _selectedId == null || !pinReady) ? null : _verify,
                    child: Text(_verifying ? l10n.cashierVerifying : l10n.cashierVerifyPin),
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
