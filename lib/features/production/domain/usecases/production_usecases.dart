import 'package:dartz/dartz.dart';
import 'package:equatable/equatable.dart';

import '../../../../core/errors/failures.dart';
import '../../../../core/usecase/usecase.dart';
import '../entities/production_order_entity.dart';
import '../repositories/production_repository.dart';

/// T081 — Production use cases.

class WatchProductionQueueUseCase extends StreamUseCase<ProductionQueueSnapshot, NoParams> {
  final ProductionRepository _repo;
  WatchProductionQueueUseCase(this._repo);

  @override
  Stream<ProductionQueueSnapshot> call(NoParams params) => _repo.watchQueue();
}

class AdvanceStepParams extends Equatable {
  final ProductionOrderEntity order;
  final ProductionStep step;
  const AdvanceStepParams(this.order, this.step);

  @override
  List<Object?> get props => [order.id, step];
}

class AdvanceProductionStepUseCase extends UseCase<String, AdvanceStepParams> {
  final ProductionRepository _repo;
  AdvanceProductionStepUseCase(this._repo);

  @override
  Future<Either<Failure, String>> call(AdvanceStepParams p) async {
    // Same rule as the server (which stays the authority): only the next step.
    if (p.order.nextStep != p.step) {
      return Left(FunctionFailure.fromReason('STEP_OUT_OF_ORDER'));
    }
    return _repo.advanceStep(p.order.id, p.step);
  }
}

class UndoProductionStepUseCase extends UseCase<String, String> {
  final ProductionRepository _repo;
  UndoProductionStepUseCase(this._repo);

  @override
  Future<Either<Failure, String>> call(String orderId) => _repo.undoStep(orderId);
}

class SetProductionNoteParams extends Equatable {
  final String orderId;
  final String note;
  const SetProductionNoteParams(this.orderId, this.note);

  @override
  List<Object?> get props => [orderId, note];
}

class SetProductionNoteUseCase extends UseCase<Unit, SetProductionNoteParams> {
  final ProductionRepository _repo;
  SetProductionNoteUseCase(this._repo);

  static const int maxLength = 500;

  @override
  Future<Either<Failure, Unit>> call(SetProductionNoteParams p) async {
    final note = p.note.trim();
    if (note.length > maxLength) return const Left(ValidationFailure('الملاحظة أطول من 500 حرف'));
    return _repo.setWorkerNote(p.orderId, note);
  }
}
