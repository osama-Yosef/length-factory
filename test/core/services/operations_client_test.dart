import 'package:dartz/dartz.dart';
import 'package:fake_cloud_firestore/fake_cloud_firestore.dart';
import 'package:firebase_auth_mocks/firebase_auth_mocks.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:length_factory/core/errors/failures.dart';
import 'package:length_factory/core/services/operations_client.dart';

/// T135 / T138 — the documents each operation writes, on an in-memory Firestore.
/// (Whether the real rules accept them is covered by functions/test/rules/spark.test.ts,
/// which sends the same shapes.)
void main() {
  late FakeFirebaseFirestore db;

  OperationsClient opsAs(String uid) => OperationsClient(
        db,
        MockFirebaseAuth(signedIn: true, mockUser: MockUser(uid: uid)),
        now: () => DateTime(2026, 12, 10, 10),
      );

  Future<Map<String, dynamic>> read(String path) async => (await db.doc(path).get()).data() ?? {};

  setUp(() async {
    db = FakeFirebaseFirestore();
    await db.doc('users/admin').set({'name': 'المدير', 'role': 'admin', 'isActive': true});
    await db.doc('users/worker').set({'name': 'العامل', 'role': 'worker', 'isActive': true});
    await db.doc('users/bob').set({
      'name': 'بوب',
      'role': 'customer',
      'isActive': true,
      'verified': false,
      'balanceCents': 0,
      'totalChargedCents': 0,
      'totalPaidCents': 0,
      'pendingOrders': 1,
    });
    await db.doc('models/m1').set({
      'name': 'طوله ساقط',
      'type': 'مكواة',
      'status': 'published',
      'baseImage': {'publicId': 'lf/m1/base'},
      'comboImages': <String, dynamic>{},
      'thicknesses': [
        {'id': 't10', 'label': '1 مم', 'valueMm': 1, 'priceCents': 45000, 'isActive': true},
      ],
      'bodyColors': [
        {'id': 'b1', 'name': 'أسود', 'hex': '#111111', 'surchargeCents': 0, 'isActive': true},
        {'id': 'b-gold', 'name': 'دهبي', 'hex': '#C9A227', 'surchargeCents': 1500, 'isActive': true},
      ],
      'accessoryColors': [
        {'id': 'a1', 'name': 'فضي', 'hex': '#C0C0C0', 'surchargeCents': 0, 'isActive': true},
      ],
    });
    await db.doc('orders/o1').set({
      'customerId': 'bob',
      'customerName': 'بوب',
      'customerPhone': '01000000004',
      'status': 'awaiting_approval',
      'estimatedTotalCents': 93000,
      'lines': [
        {
          'lineId': 'l1',
          'kind': 'model',
          'modelId': 'm1',
          'thicknessId': 't10',
          'bodyColorId': 'b-gold',
          'accessoryColorId': 'a1',
          'quantity': 2
        },
      ],
    });
    await db.doc('counters/orders').set({'next': 1001});
    await db.doc('publicConfig/delivery').set({'openOrders': 2, 'baseDays': 3, 'maxDays': 8, 'ordersPerExtraDay': 5});
  });

  group('approveOrder', () {
    test('prices from the catalog and writes order, charge, account, factory copy, number and event', () async {
      final r = await opsAs('admin').call('approveOrder', {'orderId': 'o1'}, (d) => d as Map);
      expect(r.isRight(), isTrue);

      final order = await read('orders/o1');
      expect(order['status'], 'in_production');
      expect(order['orderNumber'], 'LF-1001');
      expect(order['totalCents'], 93000); // (450 + 15) × 2
      final line = (order['lines'] as List).first as Map;
      expect(line['modelName'], 'طوله ساقط');
      expect((line['thickness'] as Map)['label'], '1 مم');
      expect((line['bodyColor'] as Map)['surchargeCents'], 1500);

      final ledger = await read('ledger/${order['chargeLedgerId']}');
      expect(ledger['type'], 'order_charge');
      expect(ledger['amountCents'], 93000);
      expect(ledger['balanceAfterCents'], 93000);

      final bob = await read('users/bob');
      expect(bob['balanceCents'], 93000);
      expect(bob['totalChargedCents'], 93000);
      expect(bob['pendingOrders'], 0);
      expect(bob['verified'], isTrue);
      expect(bob['lastLedgerId'], order['chargeLedgerId']);
      expect((await read('securityEvents/${order['chargeLedgerId']}'))['type'], 'order_approved');

      final prod = await read('productionOrders/o1');
      expect(prod['stage'], 'cutting');
      final prodLine = (prod['lines'] as List).first as Map;
      expect(prodLine['modelName'], 'طوله ساقط');
      expect(prodLine.keys.where((k) => k.toString().contains('Cents')), isEmpty);
      expect(prod.containsKey('totalCents'), isFalse);

      expect((await read('counters/orders'))['next'], 1002);
      expect((await read('publicConfig/delivery'))['openOrders'], 3);
    });

    test('auto-approval stops when the price is not what the customer saw', () async {
      await db.doc('orders/o1').update({'estimatedTotalCents': 90000});
      final r = await opsAs('admin').call('approveOrder', {'orderId': 'o1', 'auto': true}, (d) => d);
      expect((r.fold((f) => f, (_) => null)! as FunctionFailure).reason, 'PRICE_CHANGED');
      expect((await read('orders/o1'))['status'], 'awaiting_approval');
      expect((await read('users/bob'))['balanceCents'], 0);
    });

    test('a worker cannot approve', () async {
      final r = await opsAs('worker').call('approveOrder', {'orderId': 'o1'}, (d) => d);
      expect((r.fold((f) => f, (_) => null)! as FunctionFailure).reason, 'FORBIDDEN');
    });
  });

  group('payments', () {
    test('a payment is recorded once per idempotency key', () async {
      final ops = opsAs('admin');
      final input = {'customerId': 'bob', 'amountCents': 5000, 'idempotencyKey': 'k1'};
      int parse(Object? d) => ((d as Map)['balanceAfterCents'] as num).toInt();
      expect(await ops.call('recordPayment', input, parse), const Right<Failure, int>(-5000));
      expect(await ops.call('recordPayment', input, parse), const Right<Failure, int>(-5000));
      final bob = await read('users/bob');
      expect(bob['balanceCents'], -5000);
      expect(bob['totalPaidCents'], 5000);
      expect((await read('ledger/k1'))['amountCents'], -5000);
    });

    test('an adjustment without a reason is refused', () async {
      final r = await opsAs('admin').call(
          'adjustBalance', {'customerId': 'bob', 'amountCents': 100, 'idempotencyKey': 'k2', 'reason': ' '}, (d) => d);
      expect((r.fold((f) => f, (_) => null)! as FunctionFailure).reason, 'INVALID_INPUT');
    });
  });

  group('production steps', () {
    setUp(() async {
      await opsAs('admin').call('approveOrder', {'orderId': 'o1'}, (d) => d);
    });

    Future<Either<Failure, String>> step(String s) =>
        opsAs('worker').call('advanceProductionStep', {'orderId': 'o1', 'step': s}, (d) => '${(d as Map)['stage']}');

    test('weld before cut is refused', () async {
      final r = await step('weld');
      expect((r.fold((f) => f, (_) => null)! as FunctionFailure).reason, 'STEP_OUT_OF_ORDER');
    });

    test('cut → weld → paint: ready, out of the queue count; undo paint puts it back', () async {
      expect(await step('cut'), const Right<Failure, String>('welding'));
      expect(await step('weld'), const Right<Failure, String>('painting'));
      expect(await step('paint'), const Right<Failure, String>('ready'));
      expect((await read('orders/o1'))['status'], 'ready');
      expect((await read('productionOrders/o1'))['stage'], 'done');
      expect((await read('publicConfig/delivery'))['openOrders'], 2);

      final undo = await opsAs('worker').call('undoProductionStep', {'orderId': 'o1'}, (d) => '${(d as Map)['stage']}');
      expect(undo, const Right<Failure, String>('painting'));
      expect((await read('orders/o1'))['status'], 'in_production');
      expect((await read('publicConfig/delivery'))['openOrders'], 3);
    });
  });

  test('cancel a charged order gives back exactly the total', () async {
    final ops = opsAs('admin');
    await ops.call('approveOrder', {'orderId': 'o1'}, (d) => d);
    final r =
        await ops.call('cancelOrder', {'orderId': 'o1', 'reason': 'العميل لغى'}, (d) => (d as Map)['reversedCents']);
    expect(r, const Right<Failure, Object?>(93000));
    expect((await read('users/bob'))['balanceCents'], 0);
    expect((await read('productionOrders/o1')), isEmpty);
    expect((await read('publicConfig/delivery'))['openOrders'], 2);
  });
}
