import 'package:cloud_firestore/cloud_firestore.dart';

import '../domain/entities/production_stats.dart';

/// Live `publicConfig/delivery` (Spark plan): `openOrders` is kept by the same batches
/// that approve, finish, undo or cancel an order; capacity comes from its settings.
class ProductionStatsSource {
  final FirebaseFirestore _db;
  ProductionStatsSource(this._db);

  Stream<ProductionStats> watch() =>
      _db.doc('publicConfig/delivery').snapshots().map((s) => ProductionStats.fromMap(s.data()));
}
