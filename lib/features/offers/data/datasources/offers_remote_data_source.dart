import 'package:cloud_firestore/cloud_firestore.dart';

import '../../domain/entities/offer_entity.dart';
import '../../../catalog/data/catalog_publisher.dart';
import '../models/offer_mapper.dart';

class OffersRemoteDataSource {
  final FirebaseFirestore _db;
  final CatalogPublisher _publisher;
  OffersRemoteDataSource(this._db, this._publisher);

  CollectionReference<Map<String, dynamic>> get _offers => _db.collection('offers');

  /// Every offer (the rules let the admin read inactive ones too), newest end first.
  Stream<List<OfferEntity>> watchOffers() => _offers
      .orderBy('endsAt', descending: true)
      .snapshots()
      .map((s) => s.docs.map((d) => OfferMapper.fromDoc(d.id, d.data())).toList());

  String newOfferId() => _offers.doc().id;

  /// New: the whole document. Edit: an update that also deletes the fields the offer
  /// no longer has (other kind's fields, a removed image, the server's `invalidReason`),
  /// so the stored document always matches the strict schema and keeps `createdAt`.
  ///
  /// T137 — each change goes out with the rebuilt website catalog and an
  /// `offer_change` event in one batch.
  Future<void> save(OfferEntity o, {required bool isNew}) {
    final data = OfferMapper.toMap(o);
    final ref = _offers.doc(o.id);
    return _publisher.commit(
      write: (b) => isNew
          ? b.set(ref, {
              ...data,
              'createdAt': FieldValue.serverTimestamp(),
              'updatedAt': FieldValue.serverTimestamp(),
            })
          : b.update(ref, {
              for (final k in OfferMapper.allFields) k: FieldValue.delete(),
              'invalidReason': FieldValue.delete(),
              ...data,
              'updatedAt': FieldValue.serverTimestamp(),
            }),
      offers: {o.id: data},
      eventType: 'offer_change',
      targetId: o.id,
    );
  }

  Future<void> setActive(String id, bool active) async {
    final before = (await _offers.doc(id).get()).data() ?? const <String, dynamic>{};
    await _publisher.commit(
      write: (b) => b.update(_offers.doc(id), {'isActive': active, 'updatedAt': FieldValue.serverTimestamp()}),
      offers: {
        id: {...before, 'isActive': active}
      },
      eventType: 'offer_change',
      targetId: id,
    );
  }

  Future<void> delete(String id) => _publisher.commit(
        write: (b) => b.delete(_offers.doc(id)),
        offers: {id: null},
        eventType: 'offer_change',
        targetId: id,
      );
}
