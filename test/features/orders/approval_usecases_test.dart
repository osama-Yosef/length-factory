import 'package:cloud_functions/cloud_functions.dart';
import 'package:dartz/dartz.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:length_factory/core/errors/failures.dart';
import 'package:length_factory/core/services/functions_client.dart';
import 'package:length_factory/features/orders/domain/usecases/order_usecases.dart';
import 'package:mocktail/mocktail.dart';

class _MockFunctions extends Mock implements FirebaseFunctions {}

class _MockCallable extends Mock implements HttpsCallable {}

class _MockResult extends Mock implements HttpsCallableResult<Object?> {}

void main() {
  late _MockFunctions functions;
  late _MockCallable callable;
  late FunctionsClient client;

  setUp(() {
    functions = _MockFunctions();
    callable = _MockCallable();
    client = FunctionsClient(functions);
    when(() => functions.httpsCallable(any(), options: any(named: 'options'))).thenReturn(callable);
  });

  setUpAll(() => registerFallbackValue(HttpsCallableOptions()));

  test('approve calls approveOrder with the order id only', () async {
    final result = _MockResult();
    when(() => result.data).thenReturn({'orderId': 'o1', 'status': 'in_production'});
    when(() => callable.call<Object?>(any())).thenAnswer((_) async => result);

    final r = await ApproveOrderUseCase(client)('o1');

    expect(r, const Right<Failure, Unit>(unit));
    verify(() => functions.httpsCallable('approveOrder', options: any(named: 'options'))).called(1);
    verify(() => callable.call<Object?>({'orderId': 'o1'})).called(1);
  });

  test('reject needs a reason of 3..300 chars and never calls the server otherwise', () async {
    final uc = RejectOrderUseCase(client);
    expect((await uc(const RejectOrderParams('o1', '  x '))).isLeft(), isTrue);
    expect((await uc(RejectOrderParams('o1', 'a' * 301))).isLeft(), isTrue);
    verifyNever(() => functions.httpsCallable(any(), options: any(named: 'options')));
  });

  test('reject trims the reason and maps server errors to Arabic messages', () async {
    when(() => callable.call<Object?>(any())).thenThrow(
      FirebaseFunctionsException(
          code: 'failed-precondition', message: 'x', details: const {'reason': 'INVALID_TRANSITION'}),
    );

    final r = await RejectOrderUseCase(client)(const RejectOrderParams('o1', '  لون غير متاح  '));

    verify(() => callable.call<Object?>({'orderId': 'o1', 'reason': 'لون غير متاح'})).called(1);
    final failure = r.fold((f) => f, (_) => null);
    expect(failure, isA<FunctionFailure>());
    expect((failure! as FunctionFailure).reason, 'INVALID_TRANSITION');
  });
}
