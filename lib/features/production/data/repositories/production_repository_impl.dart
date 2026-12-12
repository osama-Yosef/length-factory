import 'package:dartz/dartz.dart';

import '../../../../core/errors/error_mapper.dart';
import '../../../../core/errors/failures.dart';
import '../../../../core/services/operations_client.dart';
import '../../domain/entities/production_order_entity.dart';
import '../../domain/repositories/production_repository.dart';
import '../datasources/production_remote_data_source.dart';

/// T082 — Firestore stream for reading, Cloud Functions for every change.
class ProductionRepositoryImpl implements ProductionRepository {
  final ProductionRemoteDataSource _remote;
  final OperationsClient _fn;

  ProductionRepositoryImpl(this._remote, this._fn);

  @override
  Stream<ProductionQueueSnapshot> watchQueue() => guardStream(_remote.watchQueue());

  @override
  Future<Either<Failure, String>> advanceStep(String orderId, ProductionStep step) => _fn.call(
        'advanceProductionStep',
        {'orderId': orderId, 'step': step.wire},
        _stage,
      );

  @override
  Future<Either<Failure, String>> undoStep(String orderId) =>
      _fn.call('undoProductionStep', {'orderId': orderId}, _stage);

  @override
  Future<Either<Failure, Unit>> setWorkerNote(String orderId, String note) =>
      _fn.call('setWorkerNote', {'orderId': orderId, 'note': note}, (_) => unit);

  static String _stage(Object? data) => data is Map ? '${data['stage'] ?? ''}' : '';
}
