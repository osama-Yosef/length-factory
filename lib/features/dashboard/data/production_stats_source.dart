import 'package:cloud_firestore/cloud_firestore.dart';

import '../domain/entities/production_stats.dart';

/// Live `stats/production` (admin-readable; written only by the server).
class ProductionStatsSource {
  final FirebaseFirestore _db;
  ProductionStatsSource(this._db);

  Stream<ProductionStats> watch() =>
      _db.doc('stats/production').snapshots().map((s) => ProductionStats.fromMap(s.data()));
}
