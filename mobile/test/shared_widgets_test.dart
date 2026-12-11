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
}
