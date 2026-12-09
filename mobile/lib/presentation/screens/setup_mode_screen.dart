import 'package:flutter/material.dart';
import '../../core/theme/app_theme.dart';
import '../widgets/auth_ui.dart';
import 'pair_device_screen.dart';
import 'solo_setup_screen.dart';

/// First-run setup mode selector: Solo UMKM (local-only) vs Team Cashier (pair-only).
class SetupModeScreen extends StatelessWidget {
  const SetupModeScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return AuthScaffold(
      title: 'Pilih Mode Kasir',
      subtitle: 'Tentukan cara menggunakan Chryspar di perangkat ini.',
      children: [
        _ModeOptionCard(
          icon: Icons.storefront_outlined,
          title: 'Solo UMKM (Usaha Sendiri)',
          description:
              '100% offline di perangkat ini. Kelola produk, stok, transaksi, dan backup JSON tanpa akun atau internet.',
          badge: 'Lokal + Backup JSON',
          onTap: () => Navigator.of(context).push(
            MaterialPageRoute(builder: (_) => const SoloSetupScreen()),
          ),
        ),
        const SizedBox(height: 12),
        _ModeOptionCard(
          icon: Icons.qr_code_scanner_outlined,
          title: 'Tim / Kasir (Gabung Toko)',
          description:
              'Pasangkan perangkat POS ke Web CMS menggunakan kode 6-digit atau QR dari Owner/Manager.',
          badge: 'Sinkronisasi Cloud',
          onTap: () => Navigator.of(context).push(
            MaterialPageRoute(builder: (_) => const PairDeviceScreen()),
          ),
        ),
      ],
    );
  }
}

class _ModeOptionCard extends StatelessWidget {
  final IconData icon;
  final String title;
  final String description;
  final String badge;
  final VoidCallback onTap;

  const _ModeOptionCard({
    required this.icon,
    required this.title,
    required this.description,
    required this.badge,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return Material(
      color: AppTheme.surface,
      borderRadius: BorderRadius.circular(AppTheme.radiusLg),
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(AppTheme.radiusLg),
        child: Container(
          padding: const EdgeInsets.all(16),
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(AppTheme.radiusLg),
            border: Border.all(color: AppTheme.border),
          ),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Container(
                width: 44,
                height: 44,
                decoration: BoxDecoration(
                  color: AppTheme.canvas,
                  borderRadius: BorderRadius.circular(AppTheme.radiusMd),
                ),
                child: Icon(icon, color: AppTheme.ink, size: 22),
              ),
              const SizedBox(width: 14),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        Expanded(
                          child: Text(title, style: AppTheme.sectionTitle),
                        ),
                        const Icon(
                          Icons.chevron_right,
                          size: 20,
                          color: AppTheme.inkMuted,
                        ),
                      ],
                    ),
                    const SizedBox(height: 4),
                    Text(
                      description,
                      style: AppTheme.body.copyWith(
                        color: AppTheme.inkMuted,
                        fontSize: 13,
                      ),
                    ),
                    const SizedBox(height: 8),
                    Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 10,
                        vertical: 4,
                      ),
                      decoration: BoxDecoration(
                        color: AppTheme.canvas,
                        borderRadius: BorderRadius.circular(999),
                      ),
                      child: Text(
                        badge,
                        style: AppTheme.label.copyWith(fontSize: 11),
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
