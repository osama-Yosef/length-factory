import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:fake_cloud_firestore/fake_cloud_firestore.dart';
import 'package:firebase_auth_mocks/firebase_auth_mocks.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:length_factory/features/accounts/data/datasources/accounts_remote_data_source.dart';

void main() {
  late FakeFirebaseFirestore db;
  late AccountsRemoteDataSourceImpl ds;

  setUp(() async {
    db = FakeFirebaseFirestore();
    ds = AccountsRemoteDataSourceImpl(db, () async => MockFirebaseAuth());
    await db.collection('users').doc('c1').set({
      'name': 'عميل',
      'role': 'customer',
      'balance': 5000,
      'createdAt': Timestamp.now(),
    });
    await db.collection('users').doc('w1').set({
      'name': 'عامل',
      'role': 'worker',
      'createdAt': Timestamp.now(),
    });
  });

  test('watchPayments reads payment entries from the ledger, newest first', () async {
    Future<void> entry(String id, String type, int cents, int minute, {String? note}) =>
        db.collection('ledger').doc(id).set({
          'customerId': 'c1',
          'type': type,
          'amountCents': cents,
          'actor': {'uid': 'a1', 'name': 'المدير', 'role': 'admin'},
          if (note != null) 'note': note,
          'createdAt': Timestamp.fromDate(DateTime(2026, 12, 10, 9, minute)),
        });
    await entry('p1', 'payment', -200000, 1, note: 'كاش');
    await entry('o1', 'order_charge', 500000, 2);
    await entry('p2', 'payment', -50050, 3);
    await db.collection('ledger').doc('other').set({
      'customerId': 'c2',
      'type': 'payment',
      'amountCents': -100,
      'createdAt': Timestamp.now(),
    });

    final payments = await ds.watchPayments('c1').first;

    expect(payments.map((p) => p.id), ['p2', 'p1']);
    expect(payments.first.amount, 500.5);
    expect(payments.last.amount, 2000);
    expect(payments.last.notes, 'كاش');
    expect(payments.last.adminName, 'المدير');
  });

  test('watchCustomers / watchStaff split users by role', () async {
    final customers = await ds.watchCustomers().first;
    final staff = await ds.watchStaff().first;
    expect(customers.map((u) => u.uid), ['c1']);
    expect(staff.map((u) => u.uid), ['w1']);
  });

  test('createStaffAccount writes the profile with the chosen role', () async {
    await ds.createStaffAccount(
      name: 'عامل جديد',
      phone: '01000000000',
      email: 'w2@test.com',
      password: '123456',
      role: 'worker',
    );
    final staff = await ds.watchStaff().first;
    expect(staff.any((u) => u.name == 'عامل جديد' && u.isWorker), isTrue);
  });

  test('setUserActive toggles isActive', () async {
    await ds.setUserActive('c1', false);
    final doc = await db.collection('users').doc('c1').get();
    expect(doc.data()!['isActive'], isFalse);
  });
}
