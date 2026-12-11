import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/theme/app_theme.dart';
import '../providers/app_providers.dart';
import 'auth_ui.dart';

Future<Map<String, dynamic>?> showCashierPinSelection(BuildContext context) {
  return showDialog<Map<String, dynamic>>(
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
    final selected = _selectedId;
    final pin = _pinController.text.trim();
    if (selected == null || !RegExp(r'^\d{6}$').hasMatch(pin) || _verifying) return;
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
        _error = 'PIN salah untuk kasir terpilih. Coba lagi.';
      });
      return;
    }
    final identity = ref.read(terminalIdentityProvider);
    ref.read(cashierProvider.notifier).setLoggedInCashier(
          id: selected,
          name: (verified['name'] as String?) ?? 'Kasir',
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
    final pinReady = _pinController.text.trim().length == 6;
    return AlertDialog(
      title: const Text('Pilih Kasir'),
      content: SizedBox(
        width: 360,
        child: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              if (_loading)
                const Padding(
                  padding: EdgeInsets.symmetric(vertical: 24),
                  child: Center(child: CircularProgressIndicator()),
                )
              else if (_cashiers.isEmpty)
                const Text('Tidak ada kasir dengan PIN yang dapat dipilih di terminal ini.')
              else ...[
                RadioGroup<String>(
                  groupValue: _selectedId,
                  onChanged: (value) {
                    if (_verifying) return;
                    setState(() {
                      _selectedId = value;
                      _error = null;
                    });
                  },
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      for (final cashier in _cashiers)
                        RadioListTile<String>(
                          value: cashier['id'] as String,
                          title: Text((cashier['name'] as String?) ?? 'Kasir'),
                          subtitle: Text((cashier['role'] as String?) ?? ''),
                        ),
                    ],
                  ),
                ),
                const SizedBox(height: 8),
                const Text(
                  'Masukkan PIN kasir',
                  style: TextStyle(fontWeight: FontWeight.bold, color: AppTheme.slateDark),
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
            ],
          ),
        ),
      ),
      actions: [
        TextButton(
          onPressed: _verifying ? null : () => Navigator.of(context).pop(),
          child: const Text('Batal'),
        ),
        FilledButton(
          onPressed: (_verifying || _selectedId == null || !pinReady) ? null : _verify,
          child: Text(_verifying ? 'Memeriksa...' : 'Verifikasi PIN'),
        ),
      ],
    );
  }
}
