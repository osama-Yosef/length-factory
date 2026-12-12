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
            // Painted orders stay in the collection (stage 'done') until delivery, so a
            // paint can still be undone; the queue shows only work left to do.
            snap.docs
                .where((d) => d.data()['stage'] != 'done')
                .map(ProductionOrderModel.fromDoc)
                .toList(growable: false),
            fromCache: snap.metadata.isFromCache,
          ));
}
