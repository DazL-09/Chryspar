import 'package:chryspar_mobile/core/utils/currency_formatter.dart';
import 'package:chryspar_mobile/presentation/providers/app_providers.dart';
import 'package:chryspar_mobile/presentation/widgets/app_ui.dart';
import 'package:chryspar_mobile/presentation/widgets/auth_ui.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

Widget _wrap(Widget child) {
  return MaterialApp(home: Scaffold(body: Center(child: child)));
}

class _PinHarness extends StatefulWidget {
  const _PinHarness({this.obscure = true, this.onChanged});

  final bool obscure;
  final ValueChanged<String>? onChanged;

  @override
  State<_PinHarness> createState() => _PinHarnessState();
}

class _PinHarnessState extends State<_PinHarness> {
  final TextEditingController _controller = TextEditingController();
  final FocusNode _focusNode = FocusNode();

  @override
  void dispose() {
    _controller.dispose();
    _focusNode.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return PinBoxesField(
      fieldKey: const Key('pinField'),
      controller: _controller,
      focusNode: _focusNode,
      obscure: widget.obscure,
      enabled: true,
      onChanged: (value) {
        widget.onChanged?.call(value);
        setState(() {});
      },
    );
  }
}

void main() {
  testWidgets('ProductVisual shows 2-letter initials fallback when no image', (tester) async {
    await tester.pumpWidget(
      _wrap(
        const Column(
          children: [
            ProductVisual(name: 'Kopi Susu', size: 56),
            ProductVisual(name: 'Kopi', size: 56),
            ProductVisual(name: '', size: 56),
          ],
        ),
      ),
    );

    expect(find.text('KS'), findsOneWidget);
    expect(find.text('KO'), findsOneWidget);
    expect(find.text('?'), findsOneWidget);
    expect(find.byIcon(Icons.local_cafe_outlined), findsNothing);
  });

  testWidgets('ProductVisual renders image when imageUrl is provided', (tester) async {
    await tester.pumpWidget(
      _wrap(const ProductVisual(name: 'Kopi Susu', size: 56, imageUrl: 'https://example.com/kopi.png')),
    );

    expect(find.byType(Image), findsOneWidget);
    expect(find.text('KS'), findsNothing);
  });

  testWidgets('StockPillBadge shows stock unit label', (tester) async {
    await tester.pumpWidget(_wrap(const StockPillBadge(stock: 3, lowStock: true)));

    expect(find.text('3 Unit'), findsOneWidget);
  });

  testWidgets('QtyStepperControl shows only + circle at qty 0 and pill above 0', (tester) async {
    var adds = 0;
    var increments = 0;
    var decrements = 0;

    await tester.pumpWidget(
      _wrap(
        QtyStepperControl(
          qty: 0,
          onAdd: () => adds++,
          onDecrement: () => decrements++,
          onIncrement: () => increments++,
        ),
      ),
    );

    expect(find.byIcon(Icons.add), findsOneWidget);
    expect(find.byIcon(Icons.remove), findsNothing);

    await tester.tap(find.byIcon(Icons.add));
    expect(adds, 1);

    await tester.pumpWidget(
      _wrap(
        QtyStepperControl(
          qty: 2,
          onAdd: () => adds++,
          onDecrement: () => decrements++,
          onIncrement: () => increments++,
        ),
      ),
    );

    expect(find.text('2'), findsOneWidget);
    expect(find.byIcon(Icons.remove), findsOneWidget);
    expect(find.byIcon(Icons.add), findsOneWidget);

    await tester.tap(find.byIcon(Icons.remove));
    await tester.tap(find.byIcon(Icons.add));
    expect(decrements, 1);
    expect(increments, 1);
    expect(adds, 1);
  });

  testWidgets('QtyStepperControl animates qty number on change', (tester) async {
    Widget buildQty(int qty) => _wrap(
          QtyStepperControl(
            qty: qty,
            onAdd: () {},
            onDecrement: () {},
            onIncrement: () {},
          ),
        );

    await tester.pumpWidget(buildQty(1));
    expect(find.text('1'), findsOneWidget);

    await tester.pumpWidget(buildQty(2));
    await tester.pump(const Duration(milliseconds: 60));
    expect(find.text('1'), findsOneWidget);
    expect(find.text('2'), findsOneWidget);

    await tester.pump(const Duration(milliseconds: 200));
    expect(find.text('1'), findsNothing);
    expect(find.text('2'), findsOneWidget);
  });

  testWidgets('QtyStepperControl touch targets are at least 40dp', (tester) async {
    Widget buildQty(int qty) => _wrap(
          QtyStepperControl(
            qty: qty,
            onAdd: () {},
            onDecrement: () {},
            onIncrement: () {},
          ),
        );

    await tester.pumpWidget(buildQty(0));
    final addTarget = find.ancestor(
      of: find.byIcon(Icons.add),
      matching: find.byType(GestureDetector),
    );
    expect(tester.getSize(addTarget), const Size(40, 40));

    await tester.pumpWidget(buildQty(1));
    for (final icon in [Icons.remove, Icons.add]) {
      final target = find.ancestor(
        of: find.byIcon(icon),
        matching: find.byType(GestureDetector),
      );
      expect(tester.getSize(target), const Size(40, 40), reason: '$icon');
    }
  });

  testWidgets('PillActionButton primary and outlined variants invoke callbacks', (tester) async {
    var taps = 0;

    await tester.pumpWidget(
      _wrap(
        Column(
          children: [
            PillActionButton(label: 'Lanjut', trailingIcon: Icons.arrow_forward, onPressed: () => taps++),
            PillActionButton(label: 'Pakai Link', icon: Icons.link, outlined: true, onPressed: () => taps++),
          ],
        ),
      ),
    );

    expect(find.byType(ElevatedButton), findsOneWidget);
    expect(find.byType(OutlinedButton), findsOneWidget);
    expect(tester.getSize(find.byType(ElevatedButton)).height, 52);
    expect(tester.getSize(find.byType(OutlinedButton)).height, 48);

    await tester.tap(find.text('Lanjut'));
    await tester.tap(find.text('Pakai Link'));
    expect(taps, 2);
  });

  testWidgets('PillActionButton loading disables button and shows spinner', (tester) async {
    await tester.pumpWidget(
      _wrap(const PillActionButton(label: 'Scan QR Code', icon: Icons.qr_code_scanner_outlined, loading: true, onPressed: null)),
    );

    final button = tester.widget<ElevatedButton>(find.byType(ElevatedButton));
    expect(button.onPressed, isNull);
    expect(find.byType(CircularProgressIndicator), findsOneWidget);
    expect(find.text('Scan QR Code'), findsOneWidget);
  });

  testWidgets('StepBackBar shows step label or title and invokes onBack', (tester) async {
    var backs = 0;

    await tester.pumpWidget(
      _wrap(
        Column(
          children: [
            StepBackBar(stepLabel: '2 / 2', onBack: () => backs++),
            StepBackBar(title: 'Pasangkan Perangkat', onBack: () => backs++),
          ],
        ),
      ),
    );

    expect(find.text('2 / 2'), findsOneWidget);
    expect(find.text('Pasangkan Perangkat'), findsOneWidget);

    await tester.tap(find.byIcon(Icons.arrow_back).first);
    expect(backs, 1);
  });

  testWidgets('PinBoxesField accepts 6-digit input and shows digits when not obscured', (tester) async {
    String? changed;

    await tester.pumpWidget(_wrap(_PinHarness(obscure: false, onChanged: (v) => changed = v)));

    await tester.enterText(find.byKey(const Key('pinField')), '123456');
    await tester.pump();

    expect(changed, '123456');
    expect(find.text('1'), findsOneWidget);
    expect(find.text('6'), findsOneWidget);
  });

  group('CurrencyFormatter', () {
    tearDown(() => CurrencyFormatter.setCurrencyCode('IDR'));

    test('IDR rendering is unchanged', () {
      CurrencyFormatter.setCurrencyCode('IDR');
      expect(CurrencyFormatter.formatBigInt(BigInt.from(15000)), 'Rp 15.000');
      expect(CurrencyFormatter.format(BigInt.zero), 'Rp 0');
      expect(CurrencyFormatter.format(BigInt.from(-1500)), '-Rp 1.500');
      expect(CurrencyFormatter.parse('15.000'), 15000);
    });

    test('USD uses two decimal digits', () {
      CurrencyFormatter.setCurrencyCode('USD');
      expect(CurrencyFormatter.formatBigInt(BigInt.from(15050)), '\$150.50');
      expect(CurrencyFormatter.formatBigInt(BigInt.from(15000)), '\$150.00');
      expect(CurrencyFormatter.parse('150.50'), 15050);
      expect(CurrencyFormatter.parse('150.5'), 15050);
      expect(CurrencyFormatter.formatForInput(15050), '150.50');
      expect(CurrencyFormatter.quickAmountMinors, [1000, 2000, 5000, 10000]);
    });

    test('JPY groups with commas and no decimals', () {
      CurrencyFormatter.setCurrencyCode('JPY');
      expect(CurrencyFormatter.formatBigInt(BigInt.from(15000)), '￥15,000');
    });

    test('unknown code falls back to IDR', () {
      CurrencyFormatter.setCurrencyCode('XXX');
      expect(CurrencyFormatter.currencyCode, 'IDR');
    });
  });

  test('TerminalIdentity parses currency_code with IDR fallback', () {
    expect(
      TerminalIdentity.fromStoreInfo({'currency_code': 'usd'}).currencyCode,
      'USD',
    );
    expect(
      TerminalIdentity.fromStoreInfo(const <String, dynamic>{}).currencyCode,
      'IDR',
    );
    expect(
      TerminalIdentity.fromStoreInfo({'currency_code': 'XXX'}).currencyCode,
      'IDR',
    );
    expect(
      TerminalIdentity.fromStoreInfo({
        'company_logo_url': ' https://example.test/logo.png ',
      }).companyLogoUrl,
      'https://example.test/logo.png',
    );
    expect(
      TerminalIdentity.fromStoreInfo(const <String, dynamic>{}).companyLogoUrl,
      isNull,
    );
  });

  testWidgets('showAppSnackBar dismisses on swipe right and left', (tester) async {
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: Builder(
            builder: (context) => Center(
              child: TextButton(
                onPressed: () => showAppSnackBar(context, 'Toast geser'),
                child: const Text('Tampilkan'),
              ),
            ),
          ),
        ),
      ),
    );

    Future<void> showAndSwipe(Offset offset) async {
      await tester.tap(find.text('Tampilkan'));
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 300));
      expect(find.text('Toast geser'), findsOneWidget);

      await tester.drag(find.text('Toast geser'), offset);
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 400));
      expect(find.text('Toast geser'), findsNothing);
    }

    await showAndSwipe(const Offset(220, 0));
    await showAndSwipe(const Offset(-220, 0));
  });
}
