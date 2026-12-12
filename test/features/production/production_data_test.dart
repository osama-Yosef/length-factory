import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:fake_cloud_firestore/fake_cloud_firestore.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:length_factory/features/production/data/datasources/production_remote_data_source.dart';
import 'package:length_factory/features/production/domain/entities/production_order_entity.dart';

Map<String, dynamic> _doc(String number, DateTime queuedAt, {Map<String, dynamic> production = const {}}) => {
      'orderNumber': number,
      'customerName': 'منى',
      'lines': [
        {
          'modelName': 'طوله ساقط',
          'thicknessLabel': '1.5 مم',
          'bodyColor': {'name': 'دهبي', 'hex': '#D4A017'},
          'accessoryColor': {'name': 'نحاسي', 'hex': '#B87333'},
          'quantity': 2,
          'note': 'بدون شعار',
        },
      ],
      'production': production,
      'stage': 'cutting',
      'queuedAt': Timestamp.fromDate(queuedAt),
    };

void main() {
  test('reads the queue oldest first, with lines, colors and recorded steps', () async {
    final db = FakeFirebaseFirestore();
    await db.doc('productionOrders/b').set(_doc('LF-1002', DateTime(2026, 12, 10, 9)));
    await db.doc('productionOrders/a').set(_doc('LF-1001', DateTime(2026, 12, 10, 8), production: {
          'cutAt': Timestamp.fromDate(DateTime(2026, 12, 10, 11)),
          'cutBy': {'uid': 'w1', 'name': 'حسن'},
        }));

    // Painted, waiting for delivery: not on the factory screen any more.
    await db.doc('productionOrders/done').set({..._doc('LF-1000', DateTime(2026, 12, 10, 7)), 'stage': 'done'});

    final snap = await ProductionRemoteDataSource(db).watchQueue().first;

    expect(snap.orders.map((o) => o.orderNumber), ['LF-1001', 'LF-1002']);
    final first = snap.orders.first;
    expect(first.steps[ProductionStep.cut]?.byName, 'حسن');
    expect(first.nextStep, ProductionStep.weld);
    expect(first.totalPieces, 2);
    expect(first.lines.single.bodyColor, const ProductionSwatch(name: 'دهبي', hex: '#D4A017'));
    expect(first.lines.single.note, 'بدون شعار');
    expect(snap.orders.last.nextStep, ProductionStep.cut);
  });
}
