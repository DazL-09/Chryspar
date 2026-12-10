import 'package:flutter/material.dart';
import '../../core/theme/app_theme.dart';
import '../../core/utils/responsive.dart';
import '../widgets/auth_ui.dart';
import 'pair_device_screen.dart';

class TeamModeEntryScreen extends StatelessWidget {
  const TeamModeEntryScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppTheme.canvas,
      body: SafeArea(
        child: ResponsiveCenter(
          maxWidth: 540,
          child: Padding(
            padding: const EdgeInsets.fromLTRB(24, 16, 24, 24),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                SizedBox(
                  height: 48,
                  child: Align(
                    alignment: Alignment.centerLeft,
                    child: IconButton(
                      onPressed: () => Navigator.of(context).pop(),
                      padding: EdgeInsets.zero,
                      constraints: const BoxConstraints(minWidth: 48, minHeight: 48),
                      tooltip: 'Kembali',
                      icon: const Icon(
                        Icons.arrow_back,
                        size: 22,
                        color: AppTheme.inkMuted,
                      ),
                    ),
                  ),
                ),
                Expanded(
                  child: Center(
                    child: SingleChildScrollView(
                      child: Column(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Container(
                            width: 64,
                            height: 64,
                            decoration: BoxDecoration(
                              color: AppTheme.successSoft,
                              borderRadius: BorderRadius.circular(16),
                            ),
                            child: const Icon(
                              Icons.cloud_sync_outlined,
                              size: 32,
                              color: AppTheme.success,
                            ),
                          ),
                          const SizedBox(height: 12),
                          Text(
                            'Mode Tim & Cabang',
                            textAlign: TextAlign.center,
                            style: AppTheme.hero,
                          ),
                          const SizedBox(height: 4),
                          ConstrainedBox(
                            constraints: const BoxConstraints(maxWidth: 280),
                            child: Text(
                              'Sinkronisasi stok dan transaksi otomatis dengan owner.',
                              textAlign: TextAlign.center,
                              style: AppTheme.body.copyWith(color: AppTheme.inkMuted),
                            ),
                          ),
                          const SizedBox(height: 24),
                          Container(
                            width: double.infinity,
                            padding: const EdgeInsets.all(17),
                            decoration: BoxDecoration(
                              color: AppTheme.surface,
                              borderRadius: BorderRadius.circular(AppTheme.radiusMd),
                              border: Border.all(color: AppTheme.border),
                            ),
                            child: const Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                _TeamFeatureBullet(
                                  text: 'Pairing cepat lewat link atau kode 6-digit',
                                ),
                                SizedBox(height: 12),
                                _TeamFeatureBullet(
                                  text: 'Kasir cukup pilih nama dan PIN 6-digit',
                                ),
                                SizedBox(height: 12),
                                _TeamFeatureBullet(
                                  text: 'Laporan terpantau real-time',
                                ),
                              ],
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                ),
                const SizedBox(height: 12),
                ElevatedButton(
                  onPressed: () => Navigator.of(context).push(
                    smoothRoute(const PairDeviceScreen()),
                  ),
                  style: ElevatedButton.styleFrom(
                    backgroundColor: AppTheme.ink,
                    foregroundColor: Colors.white,
                    minimumSize: const Size.fromHeight(52),
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(AppTheme.radiusMd),
                    ),
                  ),
                  child: Text(
                    'Lanjut',
                    style: AppTheme.label.copyWith(
                      fontSize: 14,
                      color: Colors.white,
                      letterSpacing: 0.1,
                    ),
                  ),
                ),
                const SizedBox(height: 8),
                Center(
                  child: TextButton(
                    onPressed: () => Navigator.of(context).pop(),
                    style: TextButton.styleFrom(
                      minimumSize: const Size(0, 48),
                      padding: const EdgeInsets.symmetric(horizontal: 12),
                    ),
                    child: Text(
                      'Ganti Mode',
                      style: AppTheme.label.copyWith(
                        color: AppTheme.inkMuted,
                      ),
                    ),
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

class _TeamFeatureBullet extends StatelessWidget {
  const _TeamFeatureBullet({required this.text});

  final String text;

  @override
  Widget build(BuildContext context) {
    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const Padding(
          padding: EdgeInsets.only(top: 1),
          child: Icon(
            Icons.check_circle,
            size: 20,
            color: AppTheme.success,
          ),
        ),
        const SizedBox(width: 12),
        Expanded(
          child: Text(
            text,
            style: AppTheme.body,
          ),
        ),
      ],
    );
  }
}
