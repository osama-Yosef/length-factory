import 'package:cloud_firestore/cloud_firestore.dart';

import '../../domain/entities/offer_entity.dart';
import '../models/offer_mapper.dart';

class OffersRemoteDataSource {
  final FirebaseFirestore _db;
  OffersRemoteDataSource(this._db);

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
  Future<void> save(OfferEntity o, {required bool isNew}) {
    final data = OfferMapper.toMap(o);
    if (isNew) {
      return _offers.doc(o.id).set({
        ...data,
        'createdAt': FieldValue.serverTimestamp(),
        'updatedAt': FieldValue.serverTimestamp(),
      });
    }
    return _offers.doc(o.id).update({
      for (final k in OfferMapper.allFields) k: FieldValue.delete(),
      'invalidReason': FieldValue.delete(),
      ...data,
      'updatedAt': FieldValue.serverTimestamp(),
    });
  }

  Future<void> setActive(String id, bool active) =>
      _offers.doc(id).update({'isActive': active, 'updatedAt': FieldValue.serverTimestamp()});

  Future<void> delete(String id) => _offers.doc(id).delete();
}
