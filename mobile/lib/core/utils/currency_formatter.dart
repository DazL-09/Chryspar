import 'package:intl/intl.dart';

class CurrencyFormatter {
  static final NumberFormat _formatter = NumberFormat.currency(
    locale: 'id_ID',
    symbol: 'Rp ',
    decimalDigits: 0,
  );

  /// Format an integer/BigInt amount in Rupiah (e.g. 25000 -> "Rp 25.000")
  static String format(num amount) {
    return _formatter.format(amount.toInt());
  }

  /// Parse user numeric string safely to integer
  static int parse(String input) {
    final cleaned = input.replaceAll(RegExp(r'[^0-9]'), '');
    return int.tryParse(cleaned) ?? 0;
  }
}
