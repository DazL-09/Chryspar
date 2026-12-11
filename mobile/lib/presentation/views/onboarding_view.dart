import 'package:flutter/material.dart';
import '../../core/theme/app_theme.dart';
import '../../core/utils/responsive.dart';
import '../widgets/auth_ui.dart';
import 'setup_mode_screen.dart';

class _OnboardingSlideData {
  final String title;
  final String description;

  const _OnboardingSlideData({
    required this.title,
    required this.description,
  });
}

const List<_OnboardingSlideData> _slides = [
  _OnboardingSlideData(
    title: 'Kelola Kasir Tanpa Ribet',
    description:
        'Catat pesanan, pantau stok barang, dan cetak struk langsung dari perangkatmu.',
  ),
  _OnboardingSlideData(
    title: 'Tetap Jalan Tanpa Internet',
    description:
        'Semua transaksi dan stok tersimpan aman di HP, tetap lancar meski sinyal hilang.',
  ),
  _OnboardingSlideData(
    title: 'Pantau Cabang Real-Time',
    description:
        'Hubungkan perangkat kasir ke Dashboard Pusat untuk memantau laporan dan shift tim.',
  ),
];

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
    final isLastSlide = _pageIndex == _slides.length - 1;

    return Scaffold(
      backgroundColor: AppTheme.canvas,
      body: SafeArea(
        child: ResponsiveCenter(
          maxWidth: 560,
          child: Padding(
            padding: const EdgeInsets.all(24),
            child: Column(
            children: [
              Expanded(
                flex: 52,
                child: Container(
                  width: double.infinity,
                  decoration: AppTheme.card(
                    color: AppTheme.surface,
                    radius: AppTheme.radiusLg,
                  ),
                  clipBehavior: Clip.antiAlias,
                  child: PageView.builder(
                    controller: _pageController,
                    itemCount: _slides.length,
                    onPageChanged: (idx) => setState(() => _pageIndex = idx),
                    itemBuilder: (_, idx) => switch (idx) {
                      0 => const _SlideReceiptIllustration(),
                      1 => const _SlideOfflineIllustration(),
                      _ => const _SlideSyncIllustration(),
                    },
                  ),
                ),
              ),
              Expanded(
                flex: 34,
                child: Center(
                  child: AnimatedSwitcher(
                    duration: const Duration(milliseconds: 240),
                    switchInCurve: Curves.easeOutCubic,
                    switchOutCurve: Curves.easeInCubic,
                    child: Column(
                      key: ValueKey<int>(_pageIndex),
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Text(
                          slide.title,
                          textAlign: TextAlign.center,
                          style: AppTheme.hero,
                        ),
                        const SizedBox(height: 8),
                        ConstrainedBox(
                          constraints: const BoxConstraints(maxWidth: 300),
                          child: Text(
                            slide.description,
                            textAlign: TextAlign.center,
                            style: AppTheme.body.copyWith(
                              color: AppTheme.inkMuted,
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              ),
              Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Row(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: List.generate(_slides.length, (idx) {
                      final active = idx == _pageIndex;
                      return AnimatedContainer(
                        duration: const Duration(milliseconds: 200),
                        margin: const EdgeInsets.symmetric(horizontal: 2),
                        width: active ? 20 : 6,
                        height: 6,
                        decoration: BoxDecoration(
                          color: active ? AppTheme.ink : AppTheme.border,
                          borderRadius: BorderRadius.circular(9999),
                        ),
                      );
                    }),
                  ),
                  const SizedBox(height: 16),
                  SizedBox(
                    height: 52,
                    width: double.infinity,
                    child: AnimatedSwitcher(
                      duration: const Duration(milliseconds: 200),
                      child: isLastSlide
                          ? SizedBox(
                              key: const ValueKey('cta'),
                              width: double.infinity,
                              child: ElevatedButton(
                                onPressed: _finish,
                                child: const Text('Pilih Mode Kasir'),
                              ),
                            )
                          : Row(
                              key: const ValueKey('nav'),
                              mainAxisAlignment: MainAxisAlignment.spaceBetween,
                              children: [
                                TextButton(
                                  onPressed: _finish,
                                  style: TextButton.styleFrom(
                                    minimumSize: const Size(48, 48),
                                    padding: const EdgeInsets.symmetric(
                                      horizontal: 8,
                                    ),
                                  ),
                                  child: Text(
                                    'Lewati',
                                    style: AppTheme.row.copyWith(
                                      color: AppTheme.inkMuted,
                                      letterSpacing: 0.1,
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
                    ),
                  ),
                ],
              ),
            ],
          ),
        ),
      ),
    ),
  );
  }
}

class _SlideReceiptIllustration extends StatelessWidget {
  const _SlideReceiptIllustration();

  @override
  Widget build(BuildContext context) {
    return Stack(
      alignment: Alignment.center,
      children: [
        Positioned.fill(
          child: CustomPaint(
            painter: _DashedRingsPainter(),
          ),
        ),
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 17, vertical: 16),
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 272),
            child: Container(
              padding: const EdgeInsets.all(13),
              decoration: AppTheme.card(
                color: AppTheme.surface,
                radius: AppTheme.radiusLg,
              ),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Expanded(
                        child: Row(
                          children: [
                            Container(
                              width: 32,
                              height: 32,
                              decoration: BoxDecoration(
                                color: AppTheme.fill,
                                borderRadius: BorderRadius.circular(
                                  AppTheme.radiusSm,
                                ),
                              ),
                              child: const Icon(
                                Icons.receipt_long_outlined,
                                size: 18,
                                color: AppTheme.ink,
                              ),
                            ),
                            const SizedBox(width: 8),
                            Flexible(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    'Struk #048',
                                    overflow: TextOverflow.ellipsis,
                                    style: AppTheme.label,
                                  ),
                                  Text(
                                    'QRIS Instan',
                                    overflow: TextOverflow.ellipsis,
                                    style: AppTheme.meta.copyWith(
                                      fontWeight: FontWeight.w400,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          ],
                        ),
                      ),
                      const SizedBox(width: 8),
                      Container(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 8,
                          vertical: 4,
                        ),
                        decoration: BoxDecoration(
                          color: AppTheme.successSoft,
                          borderRadius: BorderRadius.circular(9999),
                        ),
                        child: Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            const Icon(
                              Icons.check_circle_outline,
                              size: 14,
                              color: AppTheme.success,
                            ),
                            const SizedBox(width: 4),
                            Text(
                              'Lunas',
                              style: AppTheme.label.copyWith(
                                color: AppTheme.success,
                              ),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 12),
                  const _DashedDivider(),
                  const Padding(
                    padding: EdgeInsets.symmetric(vertical: 9),
                    child: Column(
                      children: [
                        _ReceiptItemRow(
                          qty: '2x',
                          name: 'Kopi Susu Aren',
                          price: 'Rp 44.000',
                        ),
                        SizedBox(height: 6),
                        _ReceiptItemRow(
                          qty: '1x',
                          name: 'Croissant Butter',
                          price: 'Rp 18.000',
                        ),
                        SizedBox(height: 6),
                        _ReceiptItemRow(
                          qty: '1x',
                          name: 'Matcha Latte',
                          price: 'Rp 22.000',
                        ),
                      ],
                    ),
                  ),
                  const _DashedDivider(),
                  const SizedBox(height: 12),
                  Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 12,
                      vertical: 8,
                    ),
                    decoration: BoxDecoration(
                      color: AppTheme.successSoft,
                      borderRadius: BorderRadius.circular(AppTheme.radiusMd),
                    ),
                    child: Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Flexible(
                          child: Text(
                            'Total Bayar',
                            overflow: TextOverflow.ellipsis,
                            style: AppTheme.label.copyWith(
                              color: AppTheme.success,
                            ),
                          ),
                        ),
                        const SizedBox(width: 8),
                        Text(
                          'Rp 84.000',
                          style: AppTheme.sectionTitle.copyWith(
                            color: AppTheme.success,
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ],
    );
  }
}

class _ReceiptItemRow extends StatelessWidget {
  const _ReceiptItemRow({
    required this.qty,
    required this.name,
    required this.price,
  });

  final String qty;
  final String name;
  final String price;

  @override
  Widget build(BuildContext context) {
    return Row(
      children: [
        Container(
          width: 20,
          height: 20,
          alignment: Alignment.center,
          decoration: BoxDecoration(
            color: AppTheme.fill,
            borderRadius: BorderRadius.circular(AppTheme.radiusSm),
          ),
          child: Text(
            qty,
            style: AppTheme.meta.copyWith(color: AppTheme.ink),
          ),
        ),
        const SizedBox(width: 6),
        Expanded(
          child: Text(
            name,
            style: AppTheme.meta.copyWith(
              color: AppTheme.ink,
              fontWeight: FontWeight.w400,
            ),
            overflow: TextOverflow.ellipsis,
          ),
        ),
        Text(
          price,
          style: AppTheme.row.copyWith(fontSize: 13),
        ),
      ],
    );
  }
}

class _SlideOfflineIllustration extends StatelessWidget {
  const _SlideOfflineIllustration();

  @override
  Widget build(BuildContext context) {
    return Stack(
      alignment: Alignment.center,
      children: [
        Positioned.fill(
          child: CustomPaint(
            painter: _SubtleOrbitPainter(),
          ),
        ),
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 17, vertical: 12),
          child: FittedBox(
            fit: BoxFit.scaleDown,
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 260),
            child: Stack(
              alignment: Alignment.topCenter,
              clipBehavior: Clip.none,
              children: [
                Container(
                  margin: const EdgeInsets.only(top: 14),
                  padding: const EdgeInsets.fromLTRB(13, 22, 13, 13),
                  decoration: AppTheme.card(
                    color: AppTheme.surface,
                    radius: AppTheme.radiusLg,
                  ),
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Container(
                        padding: const EdgeInsets.only(bottom: 6),
                        decoration: const BoxDecoration(
                          border: Border(
                            bottom: BorderSide(color: AppTheme.border),
                          ),
                        ),
                        child: Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            Row(
                              children: [
                                Container(
                                  width: 8,
                                  height: 8,
                                  decoration: const BoxDecoration(
                                    color: AppTheme.success,
                                    shape: BoxShape.circle,
                                  ),
                                ),
                                const SizedBox(width: 6),
                                Text('Kasir Lokal', style: AppTheme.label),
                              ],
                            ),
                            Text(
                              '09:41',
                              style: AppTheme.row.copyWith(
                                color: AppTheme.inkMuted,
                              ),
                            ),
                          ],
                        ),
                      ),
                      const SizedBox(height: 8),
                      Container(
                        padding: const EdgeInsets.all(8),
                        decoration: BoxDecoration(
                          color: AppTheme.canvas,
                          borderRadius: BorderRadius.circular(
                            AppTheme.radiusMd,
                          ),
                        ),
                        child: Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  '24 Transaksi',
                                  style: AppTheme.meta.copyWith(
                                    fontWeight: FontWeight.w400,
                                  ),
                                ),
                                Text('Rp 845.000', style: AppTheme.row),
                              ],
                            ),
                            Container(
                              width: 32,
                              height: 32,
                              decoration: BoxDecoration(
                                color: AppTheme.successSoft,
                                borderRadius: BorderRadius.circular(
                                  AppTheme.radiusSm,
                                ),
                              ),
                              child: const Icon(
                                Icons.check_circle_outline,
                                size: 18,
                                color: AppTheme.success,
                              ),
                            ),
                          ],
                        ),
                      ),
                      const SizedBox(height: 8),
                      const _OfflineOrderRow(
                        name: 'Kopi Susu Aren',
                        price: 'Rp 22.000',
                      ),
                      const SizedBox(height: 4),
                      const _OfflineOrderRow(
                        name: 'Croissant Butter',
                        price: 'Rp 18.000',
                      ),
                      const SizedBox(height: 10),
                      Container(
                        padding: const EdgeInsets.all(8),
                        decoration: BoxDecoration(
                          color: AppTheme.successSoft,
                          borderRadius: BorderRadius.circular(
                            AppTheme.radiusMd,
                          ),
                        ),
                        child: Row(
                          children: [
                            Container(
                              width: 32,
                              height: 32,
                              decoration: AppTheme.card(
                                color: AppTheme.surface,
                                radius: AppTheme.radiusSm,
                              ),
                              child: const Icon(
                                Icons.save_outlined,
                                size: 18,
                                color: AppTheme.success,
                              ),
                            ),
                            const SizedBox(width: 8),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    'Backup Lokal Aktif',
                                    style: AppTheme.label.copyWith(
                                      color: AppTheme.success,
                                    ),
                                  ),
                                  Text(
                                    'Tersimpan aman di HP',
                                    style: AppTheme.meta.copyWith(
                                      fontWeight: FontWeight.w400,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                ),
                Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 14,
                    vertical: 6,
                  ),
                  decoration: BoxDecoration(
                    color: AppTheme.success,
                    borderRadius: BorderRadius.circular(9999),
                    border: Border.all(color: Colors.white, width: 2),
                  ),
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      const Icon(
                        Icons.verified_user_outlined,
                        size: 16,
                        color: Colors.white,
                      ),
                      const SizedBox(width: 6),
                      Flexible(
                        child: Text(
                          '100% Offline Ready',
                          overflow: TextOverflow.ellipsis,
                          style: AppTheme.label.copyWith(color: Colors.white),
                        ),
                      ),
                    ],
                  ),
                ),
              ],
            ),
            ),
          ),
        ),
      ],
    );
  }
}

class _OfflineOrderRow extends StatelessWidget {
  const _OfflineOrderRow({
    required this.name,
    required this.price,
  });

  final String name;
  final String price;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 5),
      decoration: BoxDecoration(
        color: AppTheme.canvas,
        borderRadius: BorderRadius.circular(AppTheme.radiusSm),
      ),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Expanded(
            child: Text(
              name,
              overflow: TextOverflow.ellipsis,
              style: AppTheme.meta.copyWith(
                color: AppTheme.ink,
                fontWeight: FontWeight.w400,
              ),
            ),
          ),
          const SizedBox(width: 8),
          Text(
            price,
            style: AppTheme.row.copyWith(
              color: AppTheme.inkMuted,
              fontSize: 13,
            ),
          ),
        ],
      ),
    );
  }
}

class _SlideSyncIllustration extends StatelessWidget {
  const _SlideSyncIllustration();

  @override
  Widget build(BuildContext context) {
    return Stack(
      alignment: Alignment.center,
      children: [
        Positioned.fill(
          child: CustomPaint(
            painter: _SyncLinesPainter(),
          ),
        ),
        Container(
          width: 34,
          height: 34,
          decoration: BoxDecoration(
            color: AppTheme.surface,
            shape: BoxShape.circle,
            border: Border.all(color: AppTheme.success, width: 1.5),
          ),
          child: const Icon(
            Icons.sync,
            size: 18,
            color: AppTheme.success,
          ),
        ),
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 17, vertical: 16),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.center,
            children: [
              Expanded(
                child: Container(
                  padding: const EdgeInsets.all(13),
                  decoration: AppTheme.card(
                    color: AppTheme.surface,
                    radius: AppTheme.radiusMd,
                  ),
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        children: [
                          Text('Kasir POS', style: AppTheme.label),
                          Container(
                            width: 8,
                            height: 8,
                            decoration: const BoxDecoration(
                              color: AppTheme.success,
                              shape: BoxShape.circle,
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 8),
                      Container(
                        width: double.infinity,
                        padding: const EdgeInsets.all(8),
                        decoration: BoxDecoration(
                          color: AppTheme.canvas,
                          borderRadius: BorderRadius.circular(
                            AppTheme.radiusSm,
                          ),
                        ),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Container(
                              width: 48,
                              height: 8,
                              decoration: BoxDecoration(
                                color: AppTheme.border,
                                borderRadius: BorderRadius.circular(9999),
                              ),
                            ),
                            const SizedBox(height: 4),
                            Text('Rp 420.000', style: AppTheme.row),
                          ],
                        ),
                      ),
                      const SizedBox(height: 8),
                      Container(
                        width: double.infinity,
                        padding: const EdgeInsets.symmetric(
                          horizontal: 8,
                          vertical: 4,
                        ),
                        alignment: Alignment.center,
                        decoration: BoxDecoration(
                          color: AppTheme.successSoft,
                          borderRadius: BorderRadius.circular(
                            AppTheme.radiusSm,
                          ),
                        ),
                        child: Text(
                          'Sinkron',
                          style: AppTheme.label.copyWith(
                            color: AppTheme.success,
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
              ),
              const SizedBox(width: 16),
              Expanded(
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Container(
                      width: double.infinity,
                      padding: const EdgeInsets.all(13),
                      decoration: AppTheme.card(
                        color: AppTheme.surface,
                        radius: AppTheme.radiusMd,
                      ),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            'Omzet Hari Ini',
                            style: AppTheme.meta.copyWith(
                              fontWeight: FontWeight.w400,
                            ),
                          ),
                          const SizedBox(height: 4),
                          Text('Rp 4.850.000', style: AppTheme.row),
                          const SizedBox(height: 6),
                          SizedBox(
                            height: 24,
                            width: double.infinity,
                            child: CustomPaint(
                              painter: _MiniRevenueChartPainter(),
                            ),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(height: 12),
                    Container(
                      width: double.infinity,
                      padding: const EdgeInsets.symmetric(
                        horizontal: 13,
                        vertical: 9,
                      ),
                      decoration: AppTheme.card(
                        color: AppTheme.surface,
                        radius: AppTheme.radiusMd,
                      ),
                      child: Row(
                        children: [
                          Container(
                            width: 32,
                            height: 32,
                            decoration: BoxDecoration(
                              color: AppTheme.fill,
                              borderRadius: BorderRadius.circular(
                                AppTheme.radiusSm,
                              ),
                            ),
                            child: const Icon(
                              Icons.qr_code_2,
                              size: 18,
                              color: AppTheme.ink,
                            ),
                          ),
                          const SizedBox(width: 8),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  'Pairing QR',
                                  style: AppTheme.label,
                                  overflow: TextOverflow.ellipsis,
                                ),
                                Text(
                                  '6-digit kode',
                                  style: AppTheme.meta.copyWith(
                                    fontWeight: FontWeight.w400,
                                  ),
                                  overflow: TextOverflow.ellipsis,
                                ),
                              ],
                            ),
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
      ],
    );
  }
}

class _DashedDivider extends StatelessWidget {
  const _DashedDivider();

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      height: 1,
      width: double.infinity,
      child: CustomPaint(painter: _DashedLinePainter()),
    );
  }
}

class _DashedLinePainter extends CustomPainter {
  @override
  void paint(Canvas canvas, Size size) {
    final paint = Paint()
      ..color = AppTheme.border
      ..strokeWidth = 1;
    const dashWidth = 4.0;
    const dashSpace = 4.0;
    double startX = 0;
    while (startX < size.width) {
      canvas.drawLine(
        Offset(startX, 0),
        Offset(startX + dashWidth, 0),
        paint,
      );
      startX += dashWidth + dashSpace;
    }
  }

  @override
  bool shouldRepaint(covariant CustomPainter oldDelegate) => false;
}

class _DashedRingsPainter extends CustomPainter {
  @override
  void paint(Canvas canvas, Size size) {
    final center = Offset(size.width / 2, size.height / 2);
    final fillPaint = Paint()..color = AppTheme.canvas;
    canvas.drawCircle(center, size.shortestSide * 0.34, fillPaint);

    final dashPaint = Paint()
      ..color = AppTheme.border
      ..style = PaintingStyle.stroke
      ..strokeWidth = 1.5;
    final radius = size.shortestSide * 0.43;
    const dashCount = 48;
    const sweep = (2 * 3.14159265) / dashCount;
    for (int i = 0; i < dashCount; i++) {
      canvas.drawArc(
        Rect.fromCircle(center: center, radius: radius),
        i * sweep,
        sweep * 0.5,
        false,
        dashPaint,
      );
    }
  }

  @override
  bool shouldRepaint(covariant CustomPainter oldDelegate) => false;
}

class _SubtleOrbitPainter extends CustomPainter {
  @override
  void paint(Canvas canvas, Size size) {
    final center = Offset(size.width / 2, size.height / 2);
    final fillPaint = Paint()..color = AppTheme.canvas;
    canvas.drawCircle(center, size.shortestSide * 0.36, fillPaint);

    final ringPaint = Paint()
      ..color = AppTheme.border
      ..style = PaintingStyle.stroke
      ..strokeWidth = 1;
    canvas.drawCircle(center, size.shortestSide * 0.44, ringPaint);
  }

  @override
  bool shouldRepaint(covariant CustomPainter oldDelegate) => false;
}

class _SyncLinesPainter extends CustomPainter {
  @override
  void paint(Canvas canvas, Size size) {
    final paint = Paint()
      ..color = AppTheme.success
      ..strokeWidth = 1.5
      ..style = PaintingStyle.stroke;

    final start = Offset(size.width * 0.42, size.height * 0.5);
    final topEnd = Offset(size.width * 0.58, size.height * 0.32);
    final bottomEnd = Offset(size.width * 0.58, size.height * 0.68);

    _drawDashedLine(canvas, start, topEnd, paint);
    _drawDashedLine(canvas, start, bottomEnd, paint);
  }

  void _drawDashedLine(Canvas canvas, Offset p1, Offset p2, Paint paint) {
    final total = (p2 - p1).distance;
    final dir = (p2 - p1) / total;
    const dash = 4.0;
    const gap = 4.0;
    double dist = 0;
    while (dist < total) {
      final end = (dist + dash).clamp(0.0, total);
      canvas.drawLine(p1 + dir * dist, p1 + dir * end, paint);
      dist += dash + gap;
    }
  }

  @override
  bool shouldRepaint(covariant CustomPainter oldDelegate) => false;
}

class _MiniRevenueChartPainter extends CustomPainter {
  @override
  void paint(Canvas canvas, Size size) {
    final points = [
      Offset(0, size.height * 0.8),
      Offset(size.width * 0.25, size.height * 0.65),
      Offset(size.width * 0.42, size.height * 0.72),
      Offset(size.width * 0.65, size.height * 0.42),
      Offset(size.width * 0.82, size.height * 0.48),
      Offset(size.width * 0.96, size.height * 0.2),
    ];

    final path = Path()..moveTo(points.first.dx, points.first.dy);
    for (int i = 1; i < points.length; i++) {
      path.lineTo(points[i].dx, points[i].dy);
    }

    final linePaint = Paint()
      ..color = AppTheme.success
      ..strokeWidth = 2
      ..strokeCap = StrokeCap.round
      ..strokeJoin = StrokeJoin.round
      ..style = PaintingStyle.stroke;
    canvas.drawPath(path, linePaint);

    final dotPaint = Paint()..color = AppTheme.success;
    canvas.drawCircle(points.last, 3.5, dotPaint);
  }

  @override
  bool shouldRepaint(covariant CustomPainter oldDelegate) => false;
}
