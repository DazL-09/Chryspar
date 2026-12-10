import 'package:flutter/material.dart';
import '../../core/theme/app_theme.dart';
import '../../core/utils/responsive.dart';
import '../widgets/auth_ui.dart';
import 'solo_mode_entry_screen.dart';
import 'team_mode_entry_screen.dart';

class SetupModeScreen extends StatelessWidget {
  const SetupModeScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppTheme.canvas,
      body: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.fromLTRB(24, 48, 24, 24),
          child: ResponsiveCenter(
            maxWidth: 540,
            child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const SizedBox(height: 48),
              Text(
                'Sesuaikan\nKebutuhan mu',
                style: AppTheme.hero.copyWith(
                  fontSize: 30,
                  height: 36 / 30,
                  fontWeight: FontWeight.w700,
                ),
              ),
              const SizedBox(height: 8),
              ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 280),
                child: Text(
                  'Mode ini dapat diubah kapan saja\ndi Pengaturan.',
                  style: AppTheme.body.copyWith(color: AppTheme.inkMuted),
                ),
              ),
              const SizedBox(height: 28),
              _ModeOptionCard(
                badge: '100% Offline di HP',
                badgeColor: AppTheme.success,
                title: 'Solo UMKM',
                description:
                    'Kelola produk, stok, dan transaksi mandiri tanpa internet.',
                thumbnail: const _SoloReceiptThumbnail(),
                thumbnailBackground: AppTheme.successSoft,
                onTap: () => Navigator.of(context).push(
                  smoothRoute(const SoloModeEntryScreen()),
                ),
              ),
              const SizedBox(height: 16),
              _ModeOptionCard(
                badge: 'Sinkronisasi Cloud',
                badgeColor: AppTheme.ink,
                title: 'Gabung ke Dashboard Pusat',
                description:
                    'Gunakan perangkat ini sebagai kasir cabang yang terhubung dengan CMS pusat.',
                thumbnail: const _TeamQrThumbnail(),
                thumbnailBackground: AppTheme.fill,
                onTap: () => Navigator.of(context).push(
                  smoothRoute(const TeamModeEntryScreen()),
                ),
              ),
            ],
          ),
        ),
      ),
    ),
  );
  }
}

class _ModeOptionCard extends StatelessWidget {
  const _ModeOptionCard({
    required this.badge,
    required this.badgeColor,
    required this.title,
    required this.description,
    required this.thumbnail,
    required this.thumbnailBackground,
    required this.onTap,
  });

  final String badge;
  final Color badgeColor;
  final String title;
  final String description;
  final Widget thumbnail;
  final Color thumbnailBackground;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return Material(
      color: AppTheme.surface,
      borderRadius: BorderRadius.circular(AppTheme.radiusMd),
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(AppTheme.radiusMd),
        child: Container(
          padding: const EdgeInsets.all(17),
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(AppTheme.radiusMd),
            border: Border.all(color: AppTheme.border),
          ),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.center,
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      badge,
                      style: AppTheme.label.copyWith(color: badgeColor),
                    ),
                    const SizedBox(height: 4),
                    Text(title, style: AppTheme.sectionTitle),
                    const SizedBox(height: 4),
                    Text(
                      description,
                      style: AppTheme.meta.copyWith(
                        fontWeight: FontWeight.w400,
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(width: 16),
              Container(
                width: 80,
                height: 96,
                padding: const EdgeInsets.all(10),
                decoration: BoxDecoration(
                  color: thumbnailBackground,
                  borderRadius: BorderRadius.circular(AppTheme.radiusMd),
                ),
                child: thumbnail,
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _SoloReceiptThumbnail extends StatelessWidget {
  const _SoloReceiptThumbnail();

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(8),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(8),
        border: Border.all(color: AppTheme.border.withValues(alpha: 0.7)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Container(
            height: 8,
            width: 30,
            padding: const EdgeInsets.symmetric(horizontal: 2, vertical: 2),
            decoration: BoxDecoration(
              color: AppTheme.success,
              borderRadius: BorderRadius.circular(999),
            ),
            child: Align(
              alignment: Alignment.centerLeft,
              child: Container(
                width: 4,
                height: 4,
                decoration: const BoxDecoration(
                  color: Colors.white,
                  shape: BoxShape.circle,
                ),
              ),
            ),
          ),
          const SizedBox(height: 8),
          Container(
            height: 3,
            width: double.infinity,
            decoration: BoxDecoration(
              color: AppTheme.border,
              borderRadius: BorderRadius.circular(999),
            ),
          ),
          const SizedBox(height: 5),
          Container(
            height: 3,
            width: 32,
            decoration: BoxDecoration(
              color: AppTheme.border,
              borderRadius: BorderRadius.circular(999),
            ),
          ),
          const SizedBox(height: 5),
          Container(
            height: 3,
            width: 24,
            decoration: BoxDecoration(
              color: AppTheme.border,
              borderRadius: BorderRadius.circular(999),
            ),
          ),
          const Spacer(),
          Container(
            height: 4,
            width: 22,
            decoration: BoxDecoration(
              color: AppTheme.success,
              borderRadius: BorderRadius.circular(999),
            ),
          ),
        ],
      ),
    );
  }
}

class _TeamQrThumbnail extends StatelessWidget {
  const _TeamQrThumbnail();

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(8),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(8),
        border: Border.all(color: AppTheme.border.withValues(alpha: 0.7)),
      ),
      child: Column(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          const Icon(
            Icons.qr_code_2_rounded,
            size: 38,
            color: AppTheme.ink,
          ),
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 3),
            decoration: BoxDecoration(
              color: AppTheme.fill,
              borderRadius: BorderRadius.circular(999),
            ),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                _dot(AppTheme.ink),
                const SizedBox(width: 3),
                _dot(AppTheme.ink),
                const SizedBox(width: 3),
                _dot(AppTheme.ink),
                const SizedBox(width: 3),
                _dot(AppTheme.success),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _dot(Color color) {
    return Container(
      width: 4,
      height: 4,
      decoration: BoxDecoration(color: color, shape: BoxShape.circle),
    );
  }
}
