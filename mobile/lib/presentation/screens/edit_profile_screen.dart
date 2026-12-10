import 'dart:convert';
import 'dart:io';
import 'package:dio/dio.dart';
import 'package:drift/drift.dart' show Value;
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:image_picker/image_picker.dart';
import '../../core/constants/api_constants.dart';
import '../../core/theme/app_theme.dart';
import '../../core/utils/responsive.dart';
import '../../data/local/database.dart';
import '../providers/app_providers.dart';
import '../widgets/app_ui.dart';

class EditProfileScreen extends ConsumerStatefulWidget {
  const EditProfileScreen({super.key});

  @override
  ConsumerState<EditProfileScreen> createState() => _EditProfileScreenState();
}

class _EditProfileScreenState extends ConsumerState<EditProfileScreen> {
  final TextEditingController _nameController = TextEditingController();
  final TextEditingController _pinController = TextEditingController();

  String? _avatarUrl;
  String? _localPreviewPath;
  String? _email;
  String _serverUrl = ApiConstants.defaultBaseUrl;
  bool _loading = true;
  bool _uploadingAvatar = false;
  bool _saving = false;

  @override
  void initState() {
    super.initState();
    _loadInitial();
  }

  @override
  void dispose() {
    _nameController.dispose();
    _pinController.dispose();
    super.dispose();
  }

  String _resolveUserId(CashierState cashier, TerminalIdentity identity) {
    return cashier.id ?? (identity.isSolo ? 'solo' : '');
  }

  Future<void> _loadInitial() async {
    final cashier = ref.read(cashierProvider);
    final identity = ref.read(terminalIdentityProvider);
    final db = ref.read(databaseProvider);
    final security = ref.read(pinSecurityProvider);

    final userId = _resolveUserId(cashier, identity);
    final serverUrl = await security.getServerUrl();
    final profile = userId.isNotEmpty ? await db.getUserProfile(userId) : null;

    if (!mounted) return;
    setState(() {
      _serverUrl = (serverUrl != null && serverUrl.isNotEmpty)
          ? serverUrl
          : ApiConstants.defaultBaseUrl;
      _nameController.text = (profile?.name ?? '').isNotEmpty
          ? profile!.name
          : (cashier.name ?? 'Kasir');
      _avatarUrl = profile?.avatarUrl;
      _email = profile?.email;
      _loading = false;
    });
  }

  Future<void> _showAvatarPicker() async {
    if (_uploadingAvatar || _saving) return;
    final source = await showModalBottomSheet<ImageSource>(
      context: context,
      builder: (sheetCtx) => SafeArea(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            ListTile(
              leading: const Icon(Icons.photo_camera_outlined),
              title: const Text('Ambil Foto dari Kamera'),
              onTap: () => Navigator.of(sheetCtx).pop(ImageSource.camera),
            ),
            ListTile(
              leading: const Icon(Icons.photo_library_outlined),
              title: const Text('Pilih dari Galeri'),
              onTap: () => Navigator.of(sheetCtx).pop(ImageSource.gallery),
            ),
          ],
        ),
      ),
    );
    if (source == null) return;
    await _pickAndHandleAvatar(source);
  }

  Future<void> _pickAndHandleAvatar(ImageSource source) async {
    try {
      final picked = await ImagePicker().pickImage(
        source: source,
        imageQuality: 80,
        maxWidth: 1024,
      );
      if (picked == null || !mounted) return;

      final identity = ref.read(terminalIdentityProvider);
      if (identity.isSolo) {
        setState(() {
          _localPreviewPath = picked.path;
          _avatarUrl = picked.path;
        });
        return;
      }

      setState(() {
        _localPreviewPath = picked.path;
        _uploadingAvatar = true;
      });

      final file = File(picked.path);
      final bytes = await file.readAsBytes();
      final lower = picked.path.toLowerCase();
      final contentType = lower.endsWith('.jpg') || lower.endsWith('.jpeg')
          ? 'image/jpeg'
          : lower.endsWith('.webp')
              ? 'image/webp'
              : 'image/png';
      final fileName = picked.path.split(Platform.pathSeparator).last;

      final security = ref.read(pinSecurityProvider);
      final cashier = ref.read(cashierProvider);
      final token = (cashier.token != null && cashier.token!.isNotEmpty)
          ? cashier.token!
          : (await security.getDeviceToken() ?? '');
      final fp = await security.getOrCreateDeviceFingerprint();
      final dio = ref.read(dioProvider);

      final response = await dio.post(
        '$_serverUrl${ApiConstants.mediaUpload}',
        data: {
          'folder': 'avatars',
          'file_name': fileName,
          'content_type': contentType,
          'data_base64': base64Encode(bytes),
        },
        options: Options(
          headers: {
            'Content-Type': 'application/json',
            if (token.isNotEmpty) 'Authorization': 'Bearer $token',
            if (fp.isNotEmpty) 'X-Device-Fingerprint': fp,
          },
        ),
      );

      if (!mounted) return;
      if (response.data is Map && response.data['success'] == true) {
        final uploadedUrl = response.data['data']?['image_url'] as String?;
        if (uploadedUrl != null && uploadedUrl.isNotEmpty) {
          setState(() {
            _avatarUrl = uploadedUrl;
          });
          ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(content: Text('Foto profil berhasil diunggah.')),
          );
          return;
        }
      }

      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Gagal mengunggah foto profil ke server.'),
          backgroundColor: AppTheme.danger,
        ),
      );
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text('Gagal memproses foto profil: $e'),
          backgroundColor: AppTheme.danger,
        ),
      );
    } finally {
      if (mounted) {
        setState(() => _uploadingAvatar = false);
      }
    }
  }

  ImageProvider? _buildAvatarImageProvider() {
    final localPath = (_localPreviewPath ?? '').trim();
    if (localPath.isNotEmpty) {
      final file = File(localPath);
      if (file.existsSync()) {
        return FileImage(file);
      }
    }

    final rawUrl = (_avatarUrl ?? '').trim();
    if (rawUrl.isEmpty) return null;

    if (rawUrl.startsWith('http://') || rawUrl.startsWith('https://')) {
      return NetworkImage(rawUrl);
    }
    if (rawUrl.startsWith('/uploads/')) {
      return NetworkImage('$_serverUrl$rawUrl');
    }

    final file = File(rawUrl);
    if (file.existsSync()) {
      return FileImage(file);
    }
    return null;
  }

  Future<void> _saveProfile() async {
    if (_saving || _uploadingAvatar) return;

    final name = _nameController.text.trim();
    if (name.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Nama tampilan tidak boleh kosong.'),
          backgroundColor: AppTheme.danger,
        ),
      );
      return;
    }

    final newPin = _pinController.text.trim();
    if (newPin.isNotEmpty && !RegExp(r'^\d{6}$').hasMatch(newPin)) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('PIN baru harus berupa 6 digit angka.'),
          backgroundColor: AppTheme.danger,
        ),
      );
      return;
    }

    setState(() => _saving = true);

    final cashier = ref.read(cashierProvider);
    final identity = ref.read(terminalIdentityProvider);
    final db = ref.read(databaseProvider);
    final security = ref.read(pinSecurityProvider);
    final dio = ref.read(dioProvider);

    final effectiveUserId = _resolveUserId(cashier, identity);
    String? remoteWarning;

    if (!identity.isSolo) {
      final token = (cashier.token != null && cashier.token!.isNotEmpty)
          ? cashier.token!
          : (await security.getDeviceToken() ?? '');
      final fp = await security.getOrCreateDeviceFingerprint();
      final headers = {
        'Content-Type': 'application/json',
        if (token.isNotEmpty) 'Authorization': 'Bearer $token',
        if (fp.isNotEmpty) 'X-Device-Fingerprint': fp,
      };

      try {
        await dio.patch(
          '$_serverUrl${ApiConstants.usersMe}',
          data: {
            'name': name,
            if (_avatarUrl != null && _avatarUrl!.trim().isNotEmpty)
              'avatar_url': _avatarUrl!.trim(),
          },
          options: Options(headers: headers),
        );
      } on DioException catch (e) {
        final serverMsg = e.response?.data is Map
            ? e.response?.data['message']?.toString()
            : null;
        remoteWarning = serverMsg ?? 'Profil disimpan lokal (sinkronisasi server tertunda).';
      } catch (_) {
        remoteWarning = 'Profil disimpan lokal (sinkronisasi server tertunda).';
      }

      if (newPin.isNotEmpty) {
        try {
          await dio.post(
            '$_serverUrl${ApiConstants.setMyPin}',
            data: {
              'pin': newPin,
              if (effectiveUserId.isNotEmpty) 'user_id': effectiveUserId,
            },
            options: Options(headers: headers),
          );
        } on DioException catch (e) {
          final pinMsg = e.response?.data is Map
              ? e.response?.data['message']?.toString()
              : null;
          remoteWarning = pinMsg ?? 'Gagal memperbarui PIN ke server.';
        } catch (_) {
          remoteWarning = 'Gagal memperbarui PIN ke server.';
        }
      }
    }

    if (effectiveUserId.isNotEmpty) {
      await db.upsertUserProfile(
        LocalUserProfilesCompanion.insert(
          userId: effectiveUserId,
          name: name,
          email: Value(_email),
          avatarUrl: Value(_avatarUrl),
          updatedAt: Value(DateTime.now()),
        ),
      );
    }

    ref.read(cashierProvider.notifier).setLoggedInCashier(
          id: cashier.id ?? (effectiveUserId.isNotEmpty ? effectiveUserId : 'solo'),
          name: name,
          role: cashier.role ?? (identity.isSolo ? 'OWNER' : 'CASHIER'),
          storeId: cashier.storeId ?? identity.storeId ?? '',
          storeName: cashier.storeName ?? identity.outletLabel,
          companyName: cashier.companyName ?? identity.companyLabel,
          token: cashier.token,
        );

    if (!mounted) return;
    setState(() => _saving = false);

    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(remoteWarning ?? 'Profil berhasil diperbarui.'),
        backgroundColor: remoteWarning != null ? AppTheme.warn : AppTheme.success,
      ),
    );
    Navigator.of(context).pop();
  }

  @override
  Widget build(BuildContext context) {
    final cashier = ref.watch(cashierProvider);
    final identity = ref.watch(terminalIdentityProvider);
    final imageProvider = _buildAvatarImageProvider();

    final roleLabel = identity.isSolo ? 'Solo Lokal' : (cashier.role ?? 'CASHIER');
    final companyLabel = (cashier.companyName ?? '').isNotEmpty
        ? cashier.companyName!
        : identity.companyLabel;
    final storeLabel = (cashier.storeName ?? '').isNotEmpty
        ? cashier.storeName!
        : identity.outletLabel;
    final emailLabel = (_email ?? '').isNotEmpty ? _email! : '-';

    return Scaffold(
      backgroundColor: AppTheme.canvas,
      body: SafeArea(
        child: Column(
          children: [
            ScreenHeader(
              title: 'Edit Profil',
              onBack: () => Navigator.of(context).pop(),
            ),
            Expanded(
              child: _loading
                  ? const Center(child: CircularProgressIndicator())
                  : SingleChildScrollView(
                      padding: const EdgeInsets.all(16),
                      child: ResponsiveCenter(
                        maxWidth: 560,
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: [
                          Center(
                            child: GestureDetector(
                              onTap: _showAvatarPicker,
                              child: Stack(
                                children: [
                                  CircleAvatar(
                                    radius: 56,
                                    backgroundColor: AppTheme.ink,
                                    backgroundImage: imageProvider,
                                    child: imageProvider == null
                                        ? const Icon(
                                            Icons.person_outline,
                                            size: 44,
                                            color: AppTheme.inkSubtle,
                                          )
                                        : null,
                                  ),
                                  if (_uploadingAvatar)
                                    Positioned.fill(
                                      child: Container(
                                        decoration: const BoxDecoration(
                                          shape: BoxShape.circle,
                                          color: Colors.black45,
                                        ),
                                        child: const Center(
                                          child: CircularProgressIndicator(
                                            color: Colors.white,
                                            strokeWidth: 2.5,
                                          ),
                                        ),
                                      ),
                                    ),
                                  Positioned(
                                    bottom: 0,
                                    right: 0,
                                    child: Container(
                                      padding: const EdgeInsets.all(8),
                                      decoration: BoxDecoration(
                                        color: AppTheme.ink,
                                        shape: BoxShape.circle,
                                        border: Border.all(
                                          color: AppTheme.canvas,
                                          width: 2,
                                        ),
                                      ),
                                      child: const Icon(
                                        Icons.camera_alt_outlined,
                                        size: 16,
                                        color: Colors.white,
                                      ),
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          ),
                          const SizedBox(height: 8),
                          Center(
                            child: TextButton(
                              onPressed: _showAvatarPicker,
                              child: const Text('Ubah Foto Profil'),
                            ),
                          ),
                          const SizedBox(height: 16),
                          Text('Informasi Profil', style: AppTheme.sectionTitle),
                          const SizedBox(height: 10),
                          TextField(
                            controller: _nameController,
                            textInputAction: TextInputAction.next,
                            decoration: const InputDecoration(
                              labelText: 'Nama Tampilan',
                              hintText: 'Masukkan nama tampilan',
                            ),
                          ),
                          if (!identity.isSolo) ...[
                            const SizedBox(height: 14),
                            TextField(
                              controller: _pinController,
                              keyboardType: TextInputType.number,
                              obscureText: true,
                              maxLength: 6,
                              inputFormatters: [
                                FilteringTextInputFormatter.digitsOnly,
                              ],
                              decoration: const InputDecoration(
                                labelText: 'Ganti PIN 6-Digit (Opsional)',
                                hintText: 'Kosongkan jika tidak ingin mengganti PIN',
                                counterText: '',
                              ),
                            ),
                          ],
                          const SizedBox(height: 24),
                          Text('Detail Akun', style: AppTheme.sectionTitle),
                          const SizedBox(height: 10),
                          ListCard(
                            children: [
                              _infoRow('Role', roleLabel),
                              _infoRow('Company', companyLabel),
                              _infoRow('Store', storeLabel),
                              _infoRow('Email', emailLabel),
                            ],
                          ),
                          const SizedBox(height: 24),
                          ElevatedButton(
                            onPressed: (_saving || _uploadingAvatar)
                                ? null
                                : _saveProfile,
                            child: _saving
                                ? const SizedBox(
                                    height: 20,
                                    width: 20,
                                    child: CircularProgressIndicator(
                                      strokeWidth: 2,
                                      color: Colors.white,
                                    ),
                                  )
                                : const Text('Simpan Perubahan'),
                          ),
                        ],
                      ),
                    ),
                    ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _infoRow(String label, String value) {
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
      child: Row(
        children: [
          Expanded(
            child: Text(
              label,
              style: AppTheme.body.copyWith(color: AppTheme.inkMuted),
            ),
          ),
          Flexible(
            child: Text(
              value,
              style: AppTheme.row,
              textAlign: TextAlign.end,
              overflow: TextOverflow.ellipsis,
            ),
          ),
        ],
      ),
    );
  }
}
