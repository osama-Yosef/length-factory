import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:fake_cloud_firestore/fake_cloud_firestore.dart';
import 'package:firebase_auth_mocks/firebase_auth_mocks.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:length_factory/features/catalog/data/catalog_publisher.dart';

void main() {
  test('rebuilds publicCatalog/current with the change, drops drafts and ended offers, logs an event', () async {
    final db = FakeFirebaseFirestore();
    final now = DateTime(2026, 12, 12);
    await db.doc('models/a').set({'name': 'A', 'status': 'published', 'sortOrder': 2});
    await db.doc('models/b').set({'name': 'B', 'status': 'published', 'sortOrder': 1});
    await db
        .doc('offers/old')
        .set({'title': 'قديم', 'isActive': true, 'endsAt': Timestamp.fromDate(DateTime(2026, 1, 1))});
    await db
        .doc('offers/live')
        .set({'title': 'شغال', 'isActive': true, 'endsAt': Timestamp.fromDate(DateTime(2027, 1, 1))});
    final publisher =
        CatalogPublisher(db, MockFirebaseAuth(signedIn: true, mockUser: MockUser(uid: 'admin')), now: () => now);

    await publisher.commit(
      write: (b) => b.update(db.doc('models/b'), {'status': 'draft'}),
      models: {
        'b': {'name': 'B', 'status': 'draft'},
        'c': {'name': 'C', 'status': 'published', 'sortOrder': 0}
      },
      eventType: 'price_change',
      targetId: 'b',
    );

    final cat = (await db.doc('publicCatalog/current').get()).data()!;
    expect((cat['models'] as List).map((m) => (m as Map)['id']), ['c', 'a']);
    final offers = cat['offers'] as List;
    expect(offers.map((o) => (o as Map)['id']), ['live']);
    expect((offers.first as Map)['endsAt'], isA<int>());
    expect((await db.doc('models/b').get()).data()!['status'], 'draft');
    final events = await db.collection('securityEvents').get();
    expect(events.docs.single.data()['type'], 'price_change');
  });
}
