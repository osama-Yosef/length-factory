import 'package:cloud_firestore/cloud_firestore.dart';

import '../../domain/entities/production_order_entity.dart';
import '../models/production_order_model.dart';

/// T082 — Live factory queue. Reads `productionOrders` only (workers cannot read
/// `orders`, which carry prices), oldest first (FR-036).
class ProductionRemoteDataSource {
  final FirebaseFirestore _db;
  ProductionRemoteDataSource(this._db);

  Stream<ProductionQueueSnapshot> watchQueue() => _db
      .collection('productionOrders')
      .orderBy('queuedAt')
      // Metadata changes tell us when the data is served from cache (offline).
      .snapshots(includeMetadataChanges: true)
      .map((snap) => ProductionQueueSnapshot(
            snap.docs.map(ProductionOrderModel.fromDoc).toList(growable: false),
            fromCache: snap.metadata.isFromCache,
          ));
}
