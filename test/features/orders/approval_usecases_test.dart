import 'package:dartz/dartz.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:length_factory/core/errors/failures.dart';
import 'package:length_factory/core/services/operations_client.dart';
import 'package:length_factory/features/orders/domain/usecases/order_usecases.dart';
import 'package:mocktail/mocktail.dart';

class _MockOps extends Mock implements OperationsClient {}

void main() {
  late _MockOps ops;

  setUp(() => ops = _MockOps());

  test('approve runs approveOrder with the order id only', () async {
    when(() => ops.call<Unit>(any(), any(), any())).thenAnswer((_) async => const Right(unit));

    final r = await ApproveOrderUseCase(ops)('o1');

    expect(r, const Right<Failure, Unit>(unit));
    verify(() => ops.call<Unit>('approveOrder', {'orderId': 'o1'}, any())).called(1);
  });

  test('reject needs a reason of 3..300 chars and never writes otherwise', () async {
    final uc = RejectOrderUseCase(ops);
    expect((await uc(const RejectOrderParams('o1', '  x '))).isLeft(), isTrue);
    expect((await uc(RejectOrderParams('o1', 'a' * 301))).isLeft(), isTrue);
    verifyNever(() => ops.call<Unit>(any(), any(), any()));
  });

  test('reject trims the reason and passes refusals through', () async {
    when(() => ops.call<Unit>(any(), any(), any()))
        .thenAnswer((_) async => Left(FunctionFailure.fromReason('INVALID_TRANSITION')));

    final r = await RejectOrderUseCase(ops)(const RejectOrderParams('o1', '  لون غير متاح  '));

    verify(() => ops.call<Unit>('rejectOrder', {'orderId': 'o1', 'reason': 'لون غير متاح'}, any())).called(1);
    final failure = r.fold((f) => f, (_) => null);
    expect((failure! as FunctionFailure).reason, 'INVALID_TRANSITION');
  });
}
