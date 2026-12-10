import 'package:intl/intl.dart';

class CurrencyFormatter {
  static final NumberFormat _formatter = NumberFormat.currency(
    locale: 'id_ID',
    symbol: 'Rp ',
    decimalDigits: 0,
  );

  static String format(Object amount) {
    if (amount is BigInt) {
      return formatBigInt(amount);
    }
    if (amount is num) {
      return _formatter.format(amount.toInt());
    }
    return 'Rp 0';
  }

  static String formatBigInt(BigInt amount) {
    final isNegative = amount < BigInt.zero;
    final digits = (isNegative ? -amount : amount).toString();
    final buffer = StringBuffer();
    for (int i = 0; i < digits.length; i++) {
      if (i > 0 && (digits.length - i) % 3 == 0) {
        buffer.write('.');
      }
      buffer.write(digits[i]);
    }
    return '${isNegative ? '-' : ''}Rp ${buffer.toString()}';
  }

  static int parse(String input) {
    final cleaned = input.replaceAll(RegExp(r'[^0-9]'), '');
    return int.tryParse(cleaned) ?? 0;
  }

  static BigInt parseBigInt(String input) {
    final cleaned = input.replaceAll(RegExp(r'[^0-9]'), '');
    return BigInt.tryParse(cleaned) ?? BigInt.zero;
  }
}
