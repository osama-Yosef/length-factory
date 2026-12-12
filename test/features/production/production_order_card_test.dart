import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:length_factory/features/production/domain/entities/production_order_entity.dart';
import 'package:length_factory/features/production/presentation/widgets/production_order_card.dart';

void main() {
  setUpAll(() => initializeDateFormatting('ar'));

  final order = ProductionOrderEntity(
    id: 'o1',
    orderNumber: 'LF-1001',
    customerName: 'منى',
    queuedAt: DateTime(2026, 12, 10, 9),
    lines: const [
      ProductionLine(
        modelName: 'طوله ساقط',
        thicknessLabel: '1.5 مم',
        bodyColor: ProductionSwatch(name: 'دهبي', hex: '#D4A017'),
        accessoryColor: ProductionSwatch(name: 'نحاسي', hex: '#B87333'),
        quantity: 2,
      ),
    ],
    steps: {ProductionStep.cut: StepRecord(at: DateTime(2026, 12, 10, 11, 5), byUid: 'w1', byName: 'حسن')},
  );

  Future<List<ProductionStep>> pump(WidgetTester tester, {bool offline = false}) async {
    final pressed = <ProductionStep>[];
    await tester.pumpWidget(MaterialApp(
      home: Directionality(
        textDirection: TextDirection.rtl,
        child: Scaffold(
          body: SingleChildScrollView(
            child: ProductionOrderCard(
              order: order,
              queueNumber: 1,
              busy: false,
              offline: offline,
              onStep: pressed.add,
              onNote: () {},
              onPrint: () {},
            ),
          ),
        ),
      ),
    ));
    return pressed;
  }

  testWidgets('shows customer, lines and colors, and no price', (tester) async {
    await pump(tester);
    expect(find.text('منى'), findsOneWidget);
    expect(find.text('طوله ساقط · 1.5 مم'), findsOneWidget);
    expect(find.text('جسم: دهبي'), findsOneWidget);
    expect(find.text('كماليات: نحاسي'), findsOneWidget);
    expect(find.textContaining('ج.م'), findsNothing);
  });

  testWidgets('done step shows who and when; only the next step is pressable', (tester) async {
    final pressed = await pump(tester);
    expect(find.textContaining('حسن'), findsOneWidget);

    await tester.tap(find.text('تم التقطيع')); // done
    await tester.tap(find.text('تم الرش')); // later
    expect(pressed, isEmpty);

    await tester.tap(find.text('تم اللحام')); // next
    expect(pressed, [ProductionStep.weld]);
  });

  testWidgets('offline disables the next step too', (tester) async {
    final pressed = await pump(tester, offline: true);
    await tester.tap(find.text('تم اللحام'));
    expect(pressed, isEmpty);
  });
}
