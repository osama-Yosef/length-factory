import 'package:fake_cloud_firestore/fake_cloud_firestore.dart';
import 'package:firebase_auth_mocks/firebase_auth_mocks.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:length_factory/core/services/operations_client.dart';
import 'package:length_factory/features/orders/domain/auto_approver.dart';

void main() {
  late FakeFirebaseFirestore db;
  late AutoApprover approver;

  Map<String, dynamic> order(String customer, int estimate) => {
        'customerId': customer,
        'customerName': 'x',
        'customerPhone': '01000000000',
        'status': 'awaiting_approval',
        'estimatedTotalCents': estimate,
        'lines': [
          {
            'lineId': 'l1',
            'kind': 'model',
            'modelId': 'm1',
            'thicknessId': 't1',
            'bodyColorId': 'b1',
            'accessoryColorId': 'a1',
            'quantity': 1
          },
        ],
      };

  setUp(() async {
    db = FakeFirebaseFirestore();
    await db.doc('users/admin').set({'name': 'المدير', 'role': 'admin', 'isActive': true});
    for (final (id, verified) in [('v', true), ('n', false)]) {
      await db.doc('users/$id').set({
        'name': id,
        'role': 'customer',
        'isActive': true,
        'verified': verified,
        'balanceCents': 0,
        'totalChargedCents': 0,
        'totalPaidCents': 0,
        'pendingOrders': 1
      });
    }
    await db.doc('models/m1').set({
      'name': 'موديل',
      'thicknesses': [
        {'id': 't1', 'label': '1 مم', 'priceCents': 10000, 'isActive': true}
      ],
      'bodyColors': [
        {'id': 'b1', 'name': 'أسود', 'hex': '#000000', 'surchargeCents': 0, 'isActive': true}
      ],
      'accessoryColors': [
        {'id': 'a1', 'name': 'فضي', 'hex': '#C0C0C0', 'surchargeCents': 0, 'isActive': true}
      ],
    });
    final ops = OperationsClient(db, MockFirebaseAuth(signedIn: true, mockUser: MockUser(uid: 'admin')));
    approver = AutoApprover(db, ops);
  });

  tearDown(() => approver.stop());

  Future<String?> status(String id) async => (await db.doc('orders/$id').get()).data()?['status'] as String?;

  test('approves a verified customer at the price they saw; leaves the rest for the admin', () async {
    await db.doc('orders/ok').set(order('v', 10000));
    await db.doc('orders/changed').set(order('v', 9000));
    await db.doc('orders/new').set(order('n', 10000));

    approver.start();
    await Future<void>.delayed(const Duration(milliseconds: 50));
    await approver.idle;

    expect(await status('ok'), 'in_production');
    expect(await status('changed'), 'awaiting_approval');
    expect(await status('new'), 'awaiting_approval');
  });
}
