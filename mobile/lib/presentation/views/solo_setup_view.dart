import 'dart:convert';
import 'dart:io';
import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/l10n/l10n_ext.dart';
import '../../core/security/pin_security_service.dart';
import '../../core/theme/app_theme.dart';
import '../../core/utils/currency_formatter.dart';
import '../../services/json_backup_service.dart';
import '../providers/app_providers.dart';
import '../widgets/auth_ui.dart';
import 'pos_shell.dart';

class SoloSetupView extends ConsumerStatefulWidget {
  const SoloSetupView({super.key});

  @override
  ConsumerState<SoloSetupView> createState() => _SoloSetupViewState();
}

class _SoloSetupViewState extends ConsumerState<SoloSetupView> {
  final TextEditingController _storeController = TextEditingController();
  final TextEditingController _ownerController = TextEditingController();
  final TextEditingController _pinController = TextEditingController();
  final TextEditingController _confirmPinController = TextEditingController();
  final FocusNode _pinFocus = FocusNode();
  final FocusNode _confirmPinFocus = FocusNode();
  int _step = 0;
  String _currencyCode = CurrencyFormatter.defaultCurrencyCode;
  bool _showPin = false;
  bool _loading = false;
  String? _error;

  @override
  void dispose() {
    _storeController.dispose();
    _ownerController.dispose();
    _pinController.dispose();
    _confirmPinController.dispose();
    _pinFocus.dispose();
    _confirmPinFocus.dispose();
    super.dispose();
  }

  void _nextToPinStep() {
    final storeName = _storeController.text.trim();
    final ownerName = _ownerController.text.trim();
    if (storeName.isEmpty || ownerName.isEmpty) {
      setState(() => _error = context.l10n.soloSetupRequiredError);
      return;
    }
    setState(() {
      _error = null;
      _step = 1;
    });
  }

  Future<void> _submit() async {
    final storeName = _storeController.text.trim();
    final ownerName = _ownerController.text.trim();
    final pin = _pinController.text.trim();
    final confirmPin = _confirmPinController.text.trim();

    if (storeName.isEmpty || ownerName.isEmpty) {
      setState(() {
        _step = 0;
        _error = context.l10n.soloSetupRequiredError;
      });
      return;
    }
    if (!RegExp(r'^\d{6}$').hasMatch(pin)) {
      setState(() => _error = context.l10n.soloSetupPinFormatError);
      return;
    }
    if (pin != confirmPin) {
      setState(() => _error = context.l10n.soloSetupPinMismatchError);
      return;
    }

    setState(() {
      _loading = true;
      _error = null;
    });

    try {
      final security = ref.read(pinSecurityProvider);
      await security.setupSoloStore(
        storeName: storeName,
        ownerName: ownerName,
        pin: pin,
        currencyCode: _currencyCode,
      );
      await ref.read(terminalIdentityProvider.notifier).refresh();
      ref.read(cashierProvider.notifier).setLoggedInCashier(
            id: 'solo',
            name: ownerName,
            role: 'OWNER',
            storeId: 'solo',
            storeName: storeName,
            companyName: storeName,
          );

      if (!mounted) return;
      Navigator.of(context).pushAndRemoveUntil(
        MaterialPageRoute(builder: (_) => const PosShell()),
        (route) => false,
      );
    } catch (e) {
      if (!mounted) return;
      setState(() => _error = 'Gagal menyimpan pengaturan toko: $e');
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _restoreFromJsonFile() async {
    setState(() {
      _loading = true;
      _error = null;
    });

    try {
      final picked = await FilePicker.platform.pickFiles(
        type: FileType.custom,
        allowedExtensions: ['json'],
        withData: true,
      );
      if (picked == null || picked.files.isEmpty) {
        return;
      }

      final file = picked.files.first;
      String rawJson = '';
      if (file.bytes != null) {
        rawJson = utf8.decode(file.bytes!);
      } else if (file.path != null) {
        rawJson = await File(file.path!).readAsString();
      }
      if (rawJson.trim().isEmpty) {
        throw Exception('File JSON kosong.');
      }

      final db = ref.read(databaseProvider);
      final security = ref.read(pinSecurityProvider);
      await JsonBackupService().importFromJson(db, rawJson);
      try {
        final decoded = jsonDecode(rawJson);
        final backupStoreInfo = decoded is Map ? decoded['store_info'] : null;
        if (backupStoreInfo is Map && backupStoreInfo['currency_code'] is String) {
          await security.setStoreCurrencyCode(backupStoreInfo['currency_code'] as String);
        }
      } catch (_) {}
      await security.saveAppMode(PinSecurityService.modeSolo);
      await ref.read(terminalIdentityProvider.notifier).refresh();

      final storeInfo = await security.getStoreInfo();
      final cashiers = await security.getCashiers();
      final firstCashier = cashiers.isNotEmpty ? cashiers.first : null;
      ref.read(cashierProvider.notifier).setLoggedInCashier(
            id: (firstCashier?['id'] as String?) ?? 'solo',
            name: (firstCashier?['name'] as String?) ?? 'Pemilik',
            role: (firstCashier?['role'] as String?) ?? 'OWNER',
            storeId: (storeInfo?['id'] as String?) ?? 'solo',
            storeName: (storeInfo?['name'] as String?) ?? 'Toko Solo',
            companyName: (storeInfo?['company_name'] as String?) ?? 'Toko Solo',
          );

      if (!mounted) return;
      Navigator.of(context).pushAndRemoveUntil(
        MaterialPageRoute(builder: (_) => const PosShell()),
        (route) => false,
      );
    } catch (e) {
      if (!mounted) return;
      setState(() => _error = 'Gagal memulihkan file JSON: $e');
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppTheme.canvas,
      body: SafeArea(
        child: Column(
          children: [
            StepBackBar(
              padding: const EdgeInsets.fromLTRB(12, 8, 20, 0),
              backTooltip: context.l10n.commonBack,
              stepLabel: _step == 0 ? '1 / 2' : '2 / 2',
              onBack: _loading
                  ? null
                  : () {
                      if (_step == 1) {
                        setState(() {
                          _step = 0;
                          _error = null;
                        });
                      } else {
                        Navigator.of(context).maybePop();
                      }
                    },
            ),
            Expanded(
              child: SingleChildScrollView(
                padding: const EdgeInsets.fromLTRB(24, 24, 24, 16),
                child: Center(
                  child: ConstrainedBox(
                    constraints: const BoxConstraints(maxWidth: 420),
                    child: _step == 0 ? _buildIdentityStep(context) : _buildPinStep(context),
                  ),
                ),
              ),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(24, 8, 24, 20),
              child: Center(
                child: ConstrainedBox(
                  constraints: const BoxConstraints(maxWidth: 420),
                  child: _step == 0
                      ? Column(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            PillActionButton(
                              label: 'Lanjut Buat PIN',
                              trailingIcon: Icons.arrow_forward,
                              onPressed: _loading ? null : _nextToPinStep,
                            ),
                            const SizedBox(height: 16),
                            GestureDetector(
                              onTap: _loading ? null : _restoreFromJsonFile,
                              child: Wrap(
                                alignment: WrapAlignment.center,
                                crossAxisAlignment: WrapCrossAlignment.center,
                                spacing: 6,
                                children: [
                                  const Icon(
                                    Icons.upload_file_outlined,
                                    size: 16,
                                    color: AppTheme.inkMuted,
                                  ),
                                  Text.rich(
                                    TextSpan(
                                      style: AppTheme.meta.copyWith(fontSize: 13),
                                      children: const [
                                        TextSpan(text: 'Sudah punya backup? '),
                                        TextSpan(
                                          text: 'Restore file.json',
                                          style: TextStyle(
                                            color: AppTheme.ink,
                                            fontWeight: FontWeight.w600,
                                          ),
                                        ),
                                      ],
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          ],
                        )
                      : PillActionButton(
                          label: 'Selesai & Masuk POS',
                          trailingIcon: Icons.check,
                          loading: _loading,
                          onPressed: _submit,
                        ),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildIdentityStep(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text(
          'Identitas Toko',
          style: AppTheme.pageTitle.copyWith(fontSize: 24, fontWeight: FontWeight.w700),
        ),
        const SizedBox(height: 8),
        Text(
          'Masukkan nama usaha dan kasir utama. Semua data tersimpan aman secara lokal di perangkat ini.',
          style: AppTheme.body.copyWith(color: AppTheme.inkMuted, fontSize: 14, height: 1.45),
        ),
        const SizedBox(height: 24),
        if (_error != null) ...[
          AuthErrorBanner(message: _error!),
          const SizedBox(height: 16),
        ],
        Text(
          'Nama Usaha',
          style: AppTheme.label.copyWith(color: AppTheme.ink, fontSize: 13, fontWeight: FontWeight.w600),
        ),
        const SizedBox(height: 8),
        TextField(
          controller: _storeController,
          enabled: !_loading,
          textInputAction: TextInputAction.next,
          decoration: InputDecoration(
            hintText: 'Contoh: Kopi Senja',
            prefixIcon: const Icon(Icons.storefront_outlined, size: 20, color: AppTheme.inkMuted),
            filled: true,
            fillColor: AppTheme.surface,
            border: OutlineInputBorder(
              borderRadius: BorderRadius.circular(14),
              borderSide: const BorderSide(color: AppTheme.border),
            ),
            enabledBorder: OutlineInputBorder(
              borderRadius: BorderRadius.circular(14),
              borderSide: const BorderSide(color: AppTheme.border),
            ),
            focusedBorder: OutlineInputBorder(
              borderRadius: BorderRadius.circular(14),
              borderSide: const BorderSide(color: AppTheme.ink, width: 1.5),
            ),
          ),
        ),
        const SizedBox(height: 18),
        Text(
          'Nama Pemilik',
          style: AppTheme.label.copyWith(color: AppTheme.ink, fontSize: 13, fontWeight: FontWeight.w600),
        ),
        const SizedBox(height: 8),
        TextField(
          controller: _ownerController,
          enabled: !_loading,
          textInputAction: TextInputAction.done,
          onSubmitted: (_) => _loading ? null : _nextToPinStep(),
          decoration: InputDecoration(
            hintText: 'Contoh: Budi Santoso',
            prefixIcon: const Icon(Icons.person_outline, size: 20, color: AppTheme.inkMuted),
            filled: true,
            fillColor: AppTheme.surface,
            border: OutlineInputBorder(
              borderRadius: BorderRadius.circular(14),
              borderSide: const BorderSide(color: AppTheme.border),
            ),
            enabledBorder: OutlineInputBorder(
              borderRadius: BorderRadius.circular(14),
              borderSide: const BorderSide(color: AppTheme.border),
            ),
            focusedBorder: OutlineInputBorder(
              borderRadius: BorderRadius.circular(14),
              borderSide: const BorderSide(color: AppTheme.ink, width: 1.5),
            ),
          ),
        ),
        const SizedBox(height: 18),
        Text(
          'Mata Uang',
          style: AppTheme.label.copyWith(color: AppTheme.ink, fontSize: 13, fontWeight: FontWeight.w600),
        ),
        const SizedBox(height: 8),
        DropdownButtonFormField<String>(
          initialValue: _currencyCode,
          isExpanded: true,
          alignment: Alignment.centerLeft,
          items: CurrencyFormatter.supportedCurrencies.values
              .map(
                (currency) => DropdownMenuItem(
                  value: currency.code,
                  child: Text(currency.label, overflow: TextOverflow.ellipsis),
                ),
              )
              .toList(),
          onChanged: _loading
              ? null
              : (value) {
                  if (value != null) setState(() => _currencyCode = value);
                },
          decoration: InputDecoration(
            filled: true,
            fillColor: AppTheme.surface,
            border: OutlineInputBorder(
              borderRadius: BorderRadius.circular(14),
              borderSide: const BorderSide(color: AppTheme.border),
            ),
            enabledBorder: OutlineInputBorder(
              borderRadius: BorderRadius.circular(14),
              borderSide: const BorderSide(color: AppTheme.border),
            ),
            focusedBorder: OutlineInputBorder(
              borderRadius: BorderRadius.circular(14),
              borderSide: const BorderSide(color: AppTheme.ink, width: 1.5),
            ),
          ),
        ),
        const SizedBox(height: 6),
        Text(
          'Harga & transaksi memakai mata uang ini.',
          style: AppTheme.meta.copyWith(fontSize: 12),
        ),
      ],
    );
  }

  Widget _buildPinStep(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.center,
      children: [
        Container(
          width: 48,
          height: 48,
          decoration: const BoxDecoration(
            color: Color(0xFFF4F4F5),
            shape: BoxShape.circle,
          ),
          child: const Icon(Icons.lock_outline, color: AppTheme.ink, size: 22),
        ),
        const SizedBox(height: 16),
        Text(
          'Buat PIN Kasir',
          textAlign: TextAlign.center,
          style: AppTheme.pageTitle.copyWith(fontSize: 22, fontWeight: FontWeight.w700),
        ),
        const SizedBox(height: 8),
        ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 290),
          child: Text(
            'Gunakan 6 angka untuk mengunci akses kasir dan pengaturan toko.',
            textAlign: TextAlign.center,
            style: AppTheme.body.copyWith(color: AppTheme.inkMuted, fontSize: 13, height: 1.45),
          ),
        ),
        const SizedBox(height: 24),
        if (_error != null) ...[
          AuthErrorBanner(message: _error!),
          const SizedBox(height: 16),
        ],
        Text(
          'Masukkan PIN Baru',
          style: AppTheme.label.copyWith(color: AppTheme.inkMuted, fontSize: 12, fontWeight: FontWeight.w600),
        ),
        const SizedBox(height: 10),
        PinBoxesField(
          fieldKey: const Key('soloPinField'),
          controller: _pinController,
          focusNode: _pinFocus,
          obscure: !_showPin,
          enabled: !_loading,
          onChanged: (v) {
            setState(() {});
            if (v.length == 6) {
              _confirmPinFocus.requestFocus();
            }
          },
        ),
        const SizedBox(height: 20),
        Text(
          'Konfirmasi PIN',
          style: AppTheme.label.copyWith(color: AppTheme.inkMuted, fontSize: 12, fontWeight: FontWeight.w600),
        ),
        const SizedBox(height: 10),
        PinBoxesField(
          fieldKey: const Key('soloConfirmPinField'),
          controller: _confirmPinController,
          focusNode: _confirmPinFocus,
          obscure: !_showPin,
          enabled: !_loading,
          onChanged: (_) => setState(() {}),
        ),
        const SizedBox(height: 20),
        TextButton.icon(
          onPressed: () => setState(() => _showPin = !_showPin),
          icon: Icon(
            _showPin ? Icons.visibility_off_outlined : Icons.visibility_outlined,
            size: 18,
            color: AppTheme.inkMuted,
          ),
          label: Text(
            _showPin ? 'Sembunyikan angka PIN' : 'Tampilkan angka PIN',
            style: AppTheme.label.copyWith(color: AppTheme.inkMuted, fontSize: 13),
          ),
        ),
      ],
    );
  }
}
