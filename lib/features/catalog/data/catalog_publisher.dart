import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';

/// T137 — `publicCatalog/current`: the whole public catalog in ONE document, so the
/// website pays one read per visit (Spark plan: 50K reads/day).
///
/// Every model or offer save goes through [commit]: the change itself, the rebuilt
/// catalog and a `price_change` / `offer_change` security event are one batch, so
/// the website can never show a catalog that differs from the saved documents.
class CatalogPublisher {
  final FirebaseFirestore _db;
  final FirebaseAuth _auth;
  final DateTime Function() _now;

  CatalogPublisher(this._db, this._auth, {DateTime Function()? now}) : _now = now ?? DateTime.now;

  static const _internal = {'createdAt', 'updatedAt', 'invalidReason'};

  /// [write] adds the model/offer change to the batch. [models] / [offers] are the
  /// documents as they will be after it (id → data, `null` = deleted).
  Future<void> commit({
    required void Function(WriteBatch batch) write,
    Map<String, Map<String, dynamic>?> models = const {},
    Map<String, Map<String, dynamic>?> offers = const {},
    required String eventType,
    required String targetId,
  }) async {
    final uid = _auth.currentUser?.uid ?? '';
    final modelDocs = await _db.collection('models').where('status', isEqualTo: 'published').get();
    final offerDocs = await _db.collection('offers').where('isActive', isEqualTo: true).get();

    final allModels = {for (final d in modelDocs.docs) d.id: d.data()};
    for (final e in models.entries) {
      if (e.value == null || e.value!['status'] != 'published') {
        allModels.remove(e.key);
      } else {
        allModels[e.key] = e.value!;
      }
    }
    final allOffers = {for (final d in offerDocs.docs) d.id: d.data()};
    for (final e in offers.entries) {
      if (e.value == null || e.value!['isActive'] != true) {
        allOffers.remove(e.key);
      } else {
        allOffers[e.key] = e.value!;
      }
    }
    final now = _now().millisecondsSinceEpoch;
    final liveOffers = allOffers.entries.where((e) => _millis(e.value['endsAt']) > now);

    final batch = _db.batch();
    write(batch);
    batch.set(_db.doc('publicCatalog/current'), {
      'models': [
        for (final e in (allModels.entries.toList()..sort((a, b) => _order(a.value).compareTo(_order(b.value)))))
          _public(e.key, e.value),
      ],
      'offers': [for (final e in liveOffers) _public(e.key, e.value)],
      'updatedAt': FieldValue.serverTimestamp(),
    });
    batch.set(_db.collection('securityEvents').doc(), {
      'type': eventType,
      'actor': {'uid': uid, 'role': 'admin'},
      'targetUid': uid,
      'details': {'id': targetId},
      'createdAt': FieldValue.serverTimestamp(),
      'expireAt': Timestamp.fromDate(_now().add(const Duration(days: 365))),
    });
    await batch.commit();
  }

  static int _order(Map<String, dynamic> m) => (m['sortOrder'] as num?)?.toInt() ?? 0;

  static int _millis(Object? v) => switch (v) {
        Timestamp t => t.millisecondsSinceEpoch,
        DateTime d => d.millisecondsSinceEpoch,
        num n => n.toInt(),
        _ => 0,
      };

  /// Plain JSON for the site: ids inline, dates as epoch millis, no internal fields.
  static Map<String, dynamic> _public(String id, Map<String, dynamic> d) => {
        'id': id,
        for (final e in d.entries)
          if (!_internal.contains(e.key) && e.value is! FieldValue)
            e.key: e.value is Timestamp || e.value is DateTime ? _millis(e.value) : e.value,
      };
}
