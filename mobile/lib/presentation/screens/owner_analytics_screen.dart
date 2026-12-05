import 'package:dio/dio.dart';
import 'package:fl_chart/fl_chart.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/constants/api_constants.dart';
import '../../core/theme/app_theme.dart';
import '../../core/utils/currency_formatter.dart';
import '../providers/app_providers.dart';

class OwnerAnalyticsScreen extends ConsumerStatefulWidget {
  const OwnerAnalyticsScreen({super.key});

  @override
  ConsumerState<OwnerAnalyticsScreen> createState() => _OwnerAnalyticsScreenState();
}

class _OwnerAnalyticsScreenState extends ConsumerState<OwnerAnalyticsScreen> {
  bool _loading = true;
  String? _error;
  Map<String, dynamic>? _summary;

  @override
  void initState() {
    super.initState();
    _loadSummary();
  }

  Future<void> _loadSummary() async {
    setState(() {
      _loading = true;
      _error = null;
    });

    try {
      final cashier = ref.read(cashierProvider);
      final security = ref.read(pinSecurityProvider);
      final dio = ref.read(dioProvider);

      final serverUrl = await security.getServerUrl() ?? ApiConstants.defaultBaseUrl;
      final token = cashier.token ?? await security.getAccessToken() ?? '';
      final storeId = cashier.storeId ?? '';

      if (token.isEmpty) {
        setState(() {
          _error = 'Sesi login online tidak tersedia. Silakan sinkronisasi ulang.';
          _loading = false;
        });
        return;
      }

      final response = await dio.get<Map<String, dynamic>>(
        '$serverUrl${ApiConstants.reportsSummary}',
        queryParameters: storeId.isNotEmpty ? {'store_id': storeId} : null,
        options: Options(headers: {'Authorization': 'Bearer $token'}),
      );

      final body = response.data;
      if (body != null && body['success'] == true && body['data'] is Map<String, dynamic>) {
        setState(() {
          _summary = body['data'] as Map<String, dynamic>;
          _loading = false;
        });
      } else {
        setState(() {
          _error = (body?['message'] as String?) ?? 'Gagal memuat ringkasan analitik.';
          _loading = false;
        });
      }
    } catch (e) {
      setState(() {
        _error = 'Gagal terhubung ke server: $e';
        _loading = false;
      });
    }
  }

  int _asInt(dynamic value) {
    if (value is int) return value;
    if (value is double) return value.round();
    if (value is String) return int.tryParse(value) ?? 0;
    return 0;
  }

  double _asDouble(dynamic value) {
    if (value is double) return value;
    if (value is int) return value.toDouble();
    if (value is String) return double.tryParse(value) ?? 0.0;
    return 0.0;
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('Ringkasan Analitik Toko'),
        actions: [
          IconButton(
            tooltip: 'Muat Ulang',
            icon: const Icon(Icons.refresh),
            onPressed: _loading ? null : _loadSummary,
          ),
        ],
      ),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : _error != null
              ? Center(
                  child: Padding(
                    padding: const EdgeInsets.all(24),
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        const Icon(Icons.cloud_off, size: 48, color: AppTheme.textSecondary),
                        const SizedBox(height: 12),
                        Text(
                          _error!,
                          textAlign: TextAlign.center,
                          style: const TextStyle(color: AppTheme.textSecondary),
                        ),
                        const SizedBox(height: 16),
                        ElevatedButton.icon(
                          onPressed: _loadSummary,
                          icon: const Icon(Icons.refresh),
                          label: const Text('Coba Lagi'),
                        ),
                      ],
                    ),
                  ),
                )
              : _buildContent(),
    );
  }

  Widget _buildContent() {
    final data = _summary ?? <String, dynamic>{};
    final grossSales = _asInt(data['gross_sales']);
    final totalCogs = _asInt(data['total_cogs']);
    final grossProfit = _asInt(data['gross_profit']);
    final marginPct = _asDouble(data['profit_margin_pct']);
    final totalOrders = _asInt(data['total_orders']);
    final needsReview = _asInt(data['needsReviewCount']);

    final ratio = (data['payment_ratio'] as Map<String, dynamic>?) ?? <String, dynamic>{};
    final cashTotal = _asInt(ratio['cash_total']);
    final qrisTotal = _asInt(ratio['qris_total']);
    final cashPct = _asDouble(ratio['cash_pct']);
    final qrisPct = _asDouble(ratio['qris_pct']);

    final maxMetric = [grossSales, totalCogs, grossProfit, 1].reduce((a, b) => a > b ? a : b);

    return RefreshIndicator(
      onRefresh: _loadSummary,
      child: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Wrap(
            spacing: 12,
            runSpacing: 12,
            children: [
              _MetricCard(
                label: 'Omzet Penjualan',
                value: CurrencyFormatter.formatRupiah(grossSales),
                sublabel: '$totalOrders transaksi selesai',
                color: AppTheme.primaryEmerald,
              ),
              _MetricCard(
                label: 'Total Moving Average Cost',
                value: CurrencyFormatter.formatRupiah(totalCogs),
                sublabel: 'Moving Average Cost',
                color: AppTheme.accentAmber,
              ),
              _MetricCard(
                label: 'Laba Kotor',
                value: CurrencyFormatter.formatRupiah(grossProfit),
                sublabel: 'Margin ${marginPct.toStringAsFixed(1)}%',
                color: Colors.blue,
              ),
              _MetricCard(
                label: 'Anomali Stok',
                value: '$needsReview',
                sublabel: 'Pesanan needs_review',
                color: needsReview > 0 ? AppTheme.dangerRed : AppTheme.textSecondary,
              ),
            ],
          ),
          const SizedBox(height: 20),
          Card(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text(
                    'Pendapatan vs Biaya Pokok vs Laba Kotor',
                    style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold),
                  ),
                  const SizedBox(height: 16),
                  SizedBox(
                    height: 220,
                    child: BarChart(
                      BarChartData(
                        maxY: maxMetric * 1.15,
                        borderData: FlBorderData(show: false),
                        gridData: const FlGridData(show: true, drawVerticalLine: false),
                        titlesData: FlTitlesData(
                          topTitles: const AxisTitles(sideTitles: SideTitles(showTitles: false)),
                          rightTitles: const AxisTitles(sideTitles: SideTitles(showTitles: false)),
                          leftTitles: const AxisTitles(sideTitles: SideTitles(showTitles: false)),
                          bottomTitles: AxisTitles(
                            sideTitles: SideTitles(
                              showTitles: true,
                              getTitlesWidget: (value, meta) {
                                switch (value.toInt()) {
                                  case 0:
                                    return const Text('Omzet', style: TextStyle(fontSize: 12));
                                  case 1:
                                    return const Text('Biaya Pokok', style: TextStyle(fontSize: 12));
                                  case 2:
                                    return const Text('Laba', style: TextStyle(fontSize: 12));
                                  default:
                                    return const SizedBox.shrink();
                                }
                              },
                            ),
                          ),
                        ),
                        barGroups: [
                          BarChartGroupData(
                            x: 0,
                            barRods: [
                              BarChartRodData(
                                toY: grossSales.toDouble(),
                                color: AppTheme.primaryEmerald,
                                width: 28,
                                borderRadius: BorderRadius.circular(6),
                              ),
                            ],
                          ),
                          BarChartGroupData(
                            x: 1,
                            barRods: [
                              BarChartRodData(
                                toY: totalCogs.toDouble(),
                                color: AppTheme.accentAmber,
                                width: 28,
                                borderRadius: BorderRadius.circular(6),
                              ),
                            ],
                          ),
                          BarChartGroupData(
                            x: 2,
                            barRods: [
                              BarChartRodData(
                                toY: grossProfit.toDouble(),
                                color: Colors.blue,
                                width: 28,
                                borderRadius: BorderRadius.circular(6),
                              ),
                            ],
                          ),
                        ],
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),
          const SizedBox(height: 16),
          Card(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text(
                    'Rasio Pembayaran (Tunai vs QRIS)',
                    style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold),
                  ),
                  const SizedBox(height: 16),
                  if (cashTotal + qrisTotal == 0)
                    const Padding(
                      padding: EdgeInsets.symmetric(vertical: 24),
                      child: Center(
                        child: Text(
                          'Belum ada data pembayaran.',
                          style: TextStyle(color: AppTheme.textSecondary),
                        ),
                      ),
                    )
                  else
                    Row(
                      children: [
                        SizedBox(
                          width: 150,
                          height: 150,
                          child: PieChart(
                            PieChartData(
                              sectionsSpace: 2,
                              centerSpaceRadius: 36,
                              sections: [
                                PieChartSectionData(
                                  value: cashTotal.toDouble(),
                                  title: '${cashPct.toStringAsFixed(0)}%',
                                  color: AppTheme.primaryEmerald,
                                  radius: 42,
                                  titleStyle: const TextStyle(
                                    color: Colors.white,
                                    fontWeight: FontWeight.bold,
                                    fontSize: 12,
                                  ),
                                ),
                                PieChartSectionData(
                                  value: qrisTotal.toDouble(),
                                  title: '${qrisPct.toStringAsFixed(0)}%',
                                  color: Colors.blue,
                                  radius: 42,
                                  titleStyle: const TextStyle(
                                    color: Colors.white,
                                    fontWeight: FontWeight.bold,
                                    fontSize: 12,
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ),
                        const SizedBox(width: 16),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              _LegendRow(
                                color: AppTheme.primaryEmerald,
                                label: 'Tunai (CASH)',
                                amount: CurrencyFormatter.formatRupiah(cashTotal),
                                pct: '${cashPct.toStringAsFixed(1)}%',
                              ),
                              const SizedBox(height: 12),
                              _LegendRow(
                                color: Colors.blue,
                                label: 'QRIS Digital',
                                amount: CurrencyFormatter.formatRupiah(qrisTotal),
                                pct: '${qrisPct.toStringAsFixed(1)}%',
                              ),
                            ],
                          ),
                        ),
                      ],
                    ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _MetricCard extends StatelessWidget {
  final String label;
  final String value;
  final String sublabel;
  final Color color;

  const _MetricCard({
    required this.label,
    required this.value,
    required this.sublabel,
    required this.color,
  });

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      width: 170,
      child: Card(
        child: Padding(
          padding: const EdgeInsets.all(14),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                label,
                style: const TextStyle(fontSize: 12, color: AppTheme.textSecondary),
              ),
              const SizedBox(height: 6),
              Text(
                value,
                style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold, color: color),
              ),
              const SizedBox(height: 4),
              Text(
                sublabel,
                style: const TextStyle(fontSize: 11, color: AppTheme.textSecondary),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _LegendRow extends StatelessWidget {
  final Color color;
  final String label;
  final String amount;
  final String pct;

  const _LegendRow({
    required this.color,
    required this.label,
    required this.amount,
    required this.pct,
  });

  @override
  Widget build(BuildContext context) {
    return Row(
      children: [
        Container(
          width: 12,
          height: 12,
          decoration: BoxDecoration(color: color, borderRadius: BorderRadius.circular(3)),
        ),
        const SizedBox(width: 8),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text('$label ($pct)', style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 13)),
              Text(amount, style: const TextStyle(color: AppTheme.textSecondary, fontSize: 12)),
            ],
          ),
        ),
      ],
    );
  }
}
