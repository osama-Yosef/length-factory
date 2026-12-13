import 'package:cloud_firestore/cloud_firestore.dart';

import '../../../../core/constants/app_constants.dart';
import '../../domain/entities/catalog_entities.dart';
import '../catalog_publisher.dart';
import '../models/color_library_mapper.dart';
import '../models/model_mapper.dart';

class CatalogRemoteDataSource {
  final FirebaseFirestore _db;
  final CatalogPublisher _publisher;
  CatalogRemoteDataSource(this._db, this._publisher);

  CollectionReference<Map<String, dynamic>> get _models => _db.collection(FirestoreCollections.models);

  Stream<List<ModelEntity>> watchModels() => _models.orderBy('sortOrder').snapshots().map(
        (s) => s.docs.map((d) => ModelMapper.fromDoc(d.id, d.data())).toList(),
      );

  String newModelId() => _models.doc().id;

  Future<bool> isSlugTaken(String slug, String exceptId) async {
    final q = await _models.where('slug', isEqualTo: slug).limit(2).get();
    return q.docs.any((d) => d.id != exceptId);
  }

  /// T137 — the model, the website's catalog and a `price_change` event in one batch.
  Future<void> save(ModelEntity m, {required bool isNew}) async {
    final data = ModelMapper.toMap(m);
    final before = isNew ? null : (await _models.doc(m.id).get()).data();
    await _publisher.commit(
      write: (b) => b.set(
          _models.doc(m.id),
          {
            ...data,
            if (isNew) 'createdAt': FieldValue.serverTimestamp(),
            'updatedAt': FieldValue.serverTimestamp(),
          },
          SetOptions(merge: true)),
      models: {
        m.id: {...?before, ...data}
      },
      eventType: 'price_change',
      targetId: m.id,
    );
  }

  // ── The factory's colours: settings/colorLibrary (admin only) ──────────
  DocumentReference<Map<String, dynamic>> get _colorLibrary =>
      _db.collection(FirestoreCollections.settings).doc('colorLibrary');

  Stream<ColorLibrary> watchColorLibrary() =>
      _colorLibrary.snapshots().map((s) => ColorLibraryMapper.fromMap(s.data()));

  Future<ColorLibrary> getColorLibrary() async => ColorLibraryMapper.fromMap((await _colorLibrary.get()).data());

  Future<void> saveColorLibrary(ColorLibrary library) =>
      _colorLibrary.set({...ColorLibraryMapper.toMap(library), 'updatedAt': FieldValue.serverTimestamp()});

  Future<void> setStatus(String id, ModelStatus status) async {
    final before = (await _models.doc(id).get()).data() ?? const <String, dynamic>{};
    await _publisher.commit(
      write: (b) => b.update(_models.doc(id), {'status': status.wire, 'updatedAt': FieldValue.serverTimestamp()}),
      models: {
        id: {...before, 'status': status.wire}
      },
      eventType: 'price_change',
      targetId: id,
    );
  }
}
