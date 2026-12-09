import 'package:flutter/material.dart';
import '../../core/theme/app_theme.dart';
import '../widgets/auth_ui.dart';
import 'setup_mode_screen.dart';

class _OnboardingSlide {
  final String imageAsset;
  final String title;
  final String description;

  const _OnboardingSlide({
    required this.imageAsset,
    required this.title,
    required this.description,
  });
}

const List<_OnboardingSlide> _slides = [
  _OnboardingSlide(
    imageAsset: 'assets/images/onboarding_1.png',
    title: 'PERANGKAT BARU & LOGIN',
    description:
        'Pilih mode Solo UMKM (lokal) atau Tim Kasir dengan kode pairing & PIN 6-digit.',
  ),
  _OnboardingSlide(
    imageAsset: 'assets/images/onboarding_2.png',
    title: 'BUKA SHIFT KASIR',
    description:
        'Input modal awal kas sebelum melayani transaksi dan tutup shift dengan blind count.',
  ),
  _OnboardingSlide(
    imageAsset: 'assets/images/onboarding_3.png',
    title: 'SIAP TRANSAKSI POS',
    description:
        'Katalog cepat, scan barcode, pembayaran Tunai & QRIS, serta cetak struk offline.',
  ),
  _OnboardingSlide(
    imageAsset: 'assets/images/onboarding_4.png',
    title: 'KELOLA STOK & BACKUP',
    description:
        'Pantau stok menipis, edit produk lokal (Solo), atau sinkronisasi otomatis ke Web CMS.',
  ),
];

/// 4-step Figma onboarding carousel shown on first run before SetupModeScreen.
class OnboardingScreen extends StatefulWidget {
  const OnboardingScreen({super.key});

  @override
  State<OnboardingScreen> createState() => _OnboardingScreenState();
}

class _OnboardingScreenState extends State<OnboardingScreen> {
  final PageController _pageController = PageController();
  int _pageIndex = 0;

  @override
  void dispose() {
    _pageController.dispose();
    super.dispose();
  }

  void _finish() {
    Navigator.of(context).pushReplacement(
      smoothRoute(const SetupModeScreen()),
    );
  }

  void _next() {
    if (_pageIndex < _slides.length - 1) {
      _pageController.nextPage(
        duration: const Duration(milliseconds: 280),
        curve: Curves.easeOutCubic,
      );
    } else {
      _finish();
    }
  }

  @override
  Widget build(BuildContext context) {
    final slide = _slides[_pageIndex];

    return Scaffold(
      backgroundColor: AppTheme.surface,
      body: Column(
        children: [
          Expanded(
            flex: 52,
            child: ClipRRect(
              borderRadius: const BorderRadius.vertical(
                bottom: Radius.circular(36),
              ),
              child: Container(
                width: double.infinity,
                color: AppTheme.canvas,
                child: PageView.builder(
                  controller: _pageController,
                  itemCount: _slides.length,
                  onPageChanged: (idx) => setState(() => _pageIndex = idx),
                  itemBuilder: (_, idx) => Image.asset(
                    _slides[idx].imageAsset,
                    fit: BoxFit.cover,
                    width: double.infinity,
                    height: double.infinity,
                  ),
                ),
              ),
            ),
          ),
          Expanded(
            flex: 48,
            child: SafeArea(
              top: false,
              child: Padding(
                padding: const EdgeInsets.all(24),
                child: Column(
                  children: [
                    const SizedBox(height: 8),
                    AnimatedSwitcher(
                      duration: const Duration(milliseconds: 240),
                      switchInCurve: Curves.easeOutCubic,
                      switchOutCurve: Curves.easeInCubic,
                      child: Column(
                        key: ValueKey<int>(_pageIndex),
                        children: [
                          Text(
                            slide.title,
                            textAlign: TextAlign.center,
                            style: AppTheme.pageTitle.copyWith(
                              fontSize: 20,
                              letterSpacing: 0.5,
                              color: AppTheme.ink,
                            ),
                          ),
                          const SizedBox(height: 8),
                          ConstrainedBox(
                            constraints: const BoxConstraints(maxWidth: 290),
                            child: Text(
                              slide.description,
                              textAlign: TextAlign.center,
                              style: AppTheme.body.copyWith(
                                color: AppTheme.inkMuted,
                                height: 1.43,
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(height: 16),
                    Row(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: List.generate(_slides.length, (idx) {
                        final active = idx == _pageIndex;
                        return AnimatedContainer(
                          duration: const Duration(milliseconds: 200),
                          margin: const EdgeInsets.symmetric(horizontal: 2),
                          width: active ? 24 : 8,
                          height: 4,
                          decoration: BoxDecoration(
                            color: active ? AppTheme.ink : AppTheme.border,
                            borderRadius: BorderRadius.circular(9999),
                          ),
                        );
                      }),
                    ),
                    const Spacer(),
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        TextButton(
                          onPressed: _finish,
                          style: TextButton.styleFrom(
                            minimumSize: const Size(48, 48),
                            padding: const EdgeInsets.symmetric(horizontal: 4),
                          ),
                          child: Text(
                            'Lewati',
                            style: AppTheme.label.copyWith(
                              color: AppTheme.inkMuted,
                              fontSize: 12,
                              letterSpacing: 0.2,
                            ),
                          ),
                        ),
                        Material(
                          color: AppTheme.ink,
                          shape: const CircleBorder(),
                          child: InkWell(
                            onTap: _next,
                            customBorder: const CircleBorder(),
                            child: const SizedBox(
                              width: 48,
                              height: 48,
                              child: Icon(
                                Icons.arrow_forward,
                                color: Colors.white,
                                size: 22,
                              ),
                            ),
                          ),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}
