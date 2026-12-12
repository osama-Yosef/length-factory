import 'package:dartz/dartz.dart';

import '../../../../core/errors/failures.dart';
import '../entities/production_order_entity.dart';

/// T081 — The factory queue. Reads only `productionOrders`; every change goes through
/// a Cloud Function (the client never writes production state to Firestore).
abstract class ProductionRepository {
  /// Oldest first (FR-036).
  Stream<ProductionQueueSnapshot> watchQueue();

  /// Returns the new stage: `welding` | `painting` | `ready`.
  Future<Either<Failure, String>> advanceStep(String orderId, ProductionStep step);

  /// Undoes the last recorded step (5-minute window, FR-039). Returns the new stage.
  Future<Either<Failure, String>> undoStep(String orderId);

  Future<Either<Failure, Unit>> setWorkerNote(String orderId, String note);
}
