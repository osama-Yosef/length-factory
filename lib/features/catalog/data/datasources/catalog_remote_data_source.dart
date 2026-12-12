import 'package:cloud_firestore/cloud_firestore.dart';

import '../../../../core/constants/app_constants.dart';
import '../../domain/entities/catalog_entities.dart';
import '../models/model_mapper.dart';

class CatalogRemoteDataSource {
  final FirebaseFirestore _db;
  CatalogRemoteDataSource(this._db);

  CollectionReference<Map<String, dynamic>> get _models => _db.collection(FirestoreCollections.models);

  Stream<List<ModelEntity>> watchModels() => _models.orderBy('sortOrder').snapshots().map(
        (s) => s.docs.map((d) => ModelMapper.fromDoc(d.id, d.data())).toList(),
      );

  String newModelId() => _models.doc().id;

  Future<bool> isSlugTaken(String slug, String exceptId) async {
    final q = await _models.where('slug', isEqualTo: slug).limit(2).get();
    return q.docs.any((d) => d.id != exceptId);
  }

  Future<void> save(ModelEntity m, {required bool isNew}) => _models.doc(m.id).set({
        ...ModelMapper.toMap(m),
        if (isNew) 'createdAt': FieldValue.serverTimestamp(),
        'updatedAt': FieldValue.serverTimestamp(),
      }, SetOptions(merge: true));

  Future<void> setStatus(String id, ModelStatus status) =>
      _models.doc(id).update({'status': status.wire, 'updatedAt': FieldValue.serverTimestamp()});
}
