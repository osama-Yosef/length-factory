import 'dart:async';

import 'package:dartz/dartz.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:length_factory/core/cubit/load_status.dart';
import 'package:length_factory/core/errors/failures.dart';
import 'package:length_factory/features/production/domain/entities/production_order_entity.dart';
import 'package:length_factory/features/production/domain/repositories/production_repository.dart';
import 'package:length_factory/features/production/domain/usecases/production_usecases.dart';
import 'package:length_factory/features/production/presentation/cubit/production_queue_cubit.dart';

class _FakeRepo implements ProductionRepository {
  final queue = StreamController<ProductionQueueSnapshot>.broadcast();
  final calls = <String>[];
  Either<Failure, String> advanceResult = const Right('welding');
  Either<Failure, String> undoResult = const Right('cutting');

  @override
  Stream<ProductionQueueSnapshot> watchQueue() => queue.stream;

  @override
  Future<Either<Failure, String>> advanceStep(String orderId, ProductionStep step) async {
    calls.add('advance $orderId ${step.wire}');
    return advanceResult;
  }

  @override
  Future<Either<Failure, String>> undoStep(String orderId) async {
    calls.add('undo $orderId');
    return undoResult;
  }

  @override
  Future<Either<Failure, Unit>> setWorkerNote(String orderId, String note) async {
    calls.add('note $orderId $note');
    return const Right(unit);
  }
}

final _order = ProductionOrderEntity(
  id: 'o1',
  orderNumber: 'LF-1001',
  customerName: 'منى',
  lines: const [],
  queuedAt: DateTime(2026, 12, 10),
);

void main() {
  late _FakeRepo repo;
  late DateTime now;
  late ProductionQueueCubit cubit;

  setUp(() {
    repo = _FakeRepo();
    now = DateTime(2026, 12, 10, 12);
    cubit = ProductionQueueCubit(
      WatchProductionQueueUseCase(repo),
      AdvanceProductionStepUseCase(repo),
      UndoProductionStepUseCase(repo),
      SetProductionNoteUseCase(repo),
      clock: () => now,
    )..start();
  });

  tearDown(() => cubit.close());

  Future<void> emitQueue({bool fromCache = false}) async {
    repo.queue.add(ProductionQueueSnapshot([_order], fromCache: fromCache));
    await Future<void>.delayed(Duration.zero);
  }

  test('shows the live queue and the connection state', () async {
    await emitQueue(fromCache: true);
    expect(cubit.state.status, LoadStatus.loaded);
    expect(cubit.state.orders, [_order]);
    expect(cubit.state.offline, isTrue);
  });

  test('a recorded step opens a 5-minute undo window', () async {
    await emitQueue();
    await cubit.advance(_order, ProductionStep.cut);

    expect(repo.calls, ['advance o1 cut']);
    expect(cubit.state.undo?.step, ProductionStep.cut);
    expect(cubit.state.undoRemaining, const Duration(minutes: 5));
    expect(cubit.state.canUndo, isTrue);
    expect(cubit.state.pending, isEmpty);

    await cubit.undoLast();
    expect(repo.calls.last, 'undo o1');
    expect(cubit.state.undo, isNull);
  });

  test('only the next step can be pressed (checked before calling the server)', () async {
    await emitQueue();
    await cubit.advance(_order, ProductionStep.paint);
    expect(repo.calls, isEmpty);
    expect(cubit.state.message?.isError, isTrue);
  });

  test('offline: buttons do nothing and say why', () async {
    await emitQueue(fromCache: true);
    await cubit.advance(_order, ProductionStep.cut);
    expect(repo.calls, isEmpty);
    expect(cubit.state.message?.text, contains('مفيش اتصال'));
  });

  test('a server error shows its message and leaves no undo', () async {
    repo.advanceResult = Left(FunctionFailure.fromReason('STEP_OUT_OF_ORDER'));
    await emitQueue();
    await cubit.advance(_order, ProductionStep.cut);
    expect(cubit.state.undo, isNull);
    expect(cubit.state.message?.text, FunctionFailure.messagesAr['STEP_OUT_OF_ORDER']);
  });

  test('undo after the window is not offered', () async {
    await emitQueue();
    await cubit.advance(_order, ProductionStep.cut);
    now = now.add(const Duration(minutes: 6));
    await Future<void>.delayed(const Duration(milliseconds: 1100)); // one ticker tick
    expect(cubit.state.undo, isNull);
    await cubit.undoLast();
    expect(repo.calls.where((c) => c.startsWith('undo')), isEmpty);
  });
}
