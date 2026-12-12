import 'dart:math' as math;

import 'package:intl/intl.dart';

class MoneyCurrency {
  const MoneyCurrency({
    required this.code,
    required this.locale,
    required this.exponent,
    required this.symbol,
    required this.label,
    required this.groupSeparator,
    required this.decimalSeparator,
    required this.quickMajors,
  });

  final String code;
  final String locale;
  final int exponent;
  final String symbol;
  final String label;
  final String groupSeparator;
  final String decimalSeparator;
  final List<int> quickMajors;

  int minorOfMajor(int major) => major * math.pow(10, exponent).toInt();
}

class CurrencyFormatter {
  static const String defaultCurrencyCode = 'IDR';

  static const Map<String, MoneyCurrency> supportedCurrencies = {
    'IDR': MoneyCurrency(
      code: 'IDR',
      locale: 'id_ID',
      exponent: 0,
      symbol: 'Rp ',
      label: 'Rupiah (IDR)',
      groupSeparator: '.',
      decimalSeparator: ',',
      quickMajors: [50000, 100000, 200000, 500000],
    ),
    'USD': MoneyCurrency(
      code: 'USD',
      locale: 'en_US',
      exponent: 2,
      symbol: '\$',
      label: 'US Dollar (USD)',
      groupSeparator: ',',
      decimalSeparator: '.',
      quickMajors: [10, 20, 50, 100],
    ),
    'MYR': MoneyCurrency(
      code: 'MYR',
      locale: 'ms_MY',
      exponent: 2,
      symbol: 'RM',
      label: 'Ringgit Malaysia (MYR)',
      groupSeparator: ',',
      decimalSeparator: '.',
      quickMajors: [10, 20, 50, 100],
    ),
    'SGD': MoneyCurrency(
      code: 'SGD',
      locale: 'en_SG',
      exponent: 2,
      symbol: '\$',
      label: 'Singapore Dollar (SGD)',
      groupSeparator: ',',
      decimalSeparator: '.',
      quickMajors: [10, 20, 50, 100],
    ),
    'EUR': MoneyCurrency(
      code: 'EUR',
      locale: 'en_IE',
      exponent: 2,
      symbol: '€',
      label: 'Euro (EUR)',
      groupSeparator: ',',
      decimalSeparator: '.',
      quickMajors: [10, 20, 50, 100],
    ),
    'JPY': MoneyCurrency(
      code: 'JPY',
      locale: 'ja_JP',
      exponent: 0,
      symbol: '￥',
      label: 'Yen (JPY)',
      groupSeparator: ',',
      decimalSeparator: '.',
      quickMajors: [1000, 5000, 10000, 50000],
    ),
  };

  static MoneyCurrency _current = supportedCurrencies[defaultCurrencyCode]!;
  static NumberFormat _formatter = _buildFormatter(_current);

  static MoneyCurrency get currency => _current;
  static String get currencyCode => _current.code;
  static String get symbol => _current.symbol;
  static String get symbolLabel => _current.symbol.trim();
  static int get exponent => _current.exponent;

  static NumberFormat _buildFormatter(MoneyCurrency currency) => NumberFormat.currency(
        locale: currency.locale,
        symbol: currency.symbol,
        decimalDigits: currency.exponent,
      );

  static void setCurrencyCode(String? code) {
    final normalized = code?.trim().toUpperCase();
    _current = supportedCurrencies[normalized] ?? supportedCurrencies[defaultCurrencyCode]!;
    _formatter = _buildFormatter(_current);
  }

  static List<int> get quickAmountMinors =>
      _current.quickMajors.map(_current.minorOfMajor).toList();

  static double _toMajor(BigInt minor) =>
      minor.toDouble() / math.pow(10, _current.exponent).toDouble();

  static String format(Object amount) {
    if (amount is BigInt) {
      return formatBigInt(amount);
    }
    if (amount is num) {
      return formatBigInt(BigInt.from(amount.toInt()));
    }
    return formatBigInt(BigInt.zero);
  }

  static String formatBigInt(BigInt minor) => _formatter.format(_toMajor(minor));

  static String formatInCurrency(String? code, Object amount) {
    final resolved = supportedCurrencies[code?.trim().toUpperCase()] ?? _current;
    final minor = amount is BigInt ? amount : BigInt.from((amount as num).toInt());
    final formatter = resolved.code == _current.code
        ? _formatter
        : _buildFormatter(resolved);
    return formatter.format(minor.toDouble() / math.pow(10, resolved.exponent).toDouble());
  }

  static String formatForInput(int minor) {
    return formatBigInt(BigInt.from(minor)).replaceFirst(_current.symbol, '').trim();
  }

  static int parse(String input) {
    final value = parseBigInt(input);
    return value.isValidInt ? value.toInt() : 0;
  }

  static BigInt parseBigInt(String input) {
    var cleaned = input.replaceAll(_current.groupSeparator, '');
    final allowed = RegExp('[^0-9${_current.decimalSeparator == '.' ? '.' : ','}]');
    cleaned = cleaned.replaceAll(allowed, '');
    if (cleaned.isEmpty || cleaned == _current.decimalSeparator) {
      return BigInt.zero;
    }
    final parts = cleaned.split(_current.decimalSeparator);
    final intPart = parts.first.isEmpty ? '0' : parts.first;
    final exp = _current.exponent;
    if (exp == 0) {
      return BigInt.tryParse(intPart) ?? BigInt.zero;
    }
    final fraction = parts.length > 1 ? parts.sublist(1).join() : '';
    final padded = fraction.padRight(exp, '0').substring(0, exp);
    final scale = BigInt.from(10).pow(exp);
    return (BigInt.tryParse(intPart) ?? BigInt.zero) * scale +
        (padded.isEmpty ? BigInt.zero : BigInt.parse(padded));
  }
}
