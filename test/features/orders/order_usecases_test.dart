import 'package:dartz/dartz.dart' show Right, unit;
import 'package:flutter_test/flutter_test.dart';
import 'package:length_factory/core/errors/failures.dart';
import 'package:length_factory/features/orders/domain/entities/order_entity.dart';
import 'package:length_factory/features/orders/domain/repositories/order_repository.dart';
import 'package:length_factory/features/orders/domain/usecases/order_usecases.dart';
import 'package:mocktail/mocktail.dart';

import '../../helpers/fixtures.dart';

class MockOrderRepository extends Mock implements OrderRepository {}

void main() {
  late MockOrderRepository repo;

  setUpAll(() => registerFallbackValue(order()));
  setUp(() => repo = MockOrderRepository());

  group('UpdateOrderStatusUseCase', () {
    test('allows valid transitions', () async {
      when(() => repo.updateStatus(any(), any())).thenAnswer((_) async => const Right(unit));
      final r = await UpdateOrderStatusUseCase(repo)(UpdateOrderStatusParams(order(), 'preparing'));
      expect(r, const Right(unit));
    });

    test('blocks invalid transitions (e.g. completed → pending)', () async {
      final r = await UpdateOrderStatusUseCase(repo)(
        UpdateOrderStatusParams(order(status: 'completed'), 'pending'),
      );
      expect(r.fold((f) => f, (_) => null), isA<ValidationFailure>());
      verifyNever(() => repo.updateStatus(any(), any()));
    });
  });

  test('OrderStatusFlow', () {
    expect(OrderStatusFlow.next('pending'), ['preparing', 'cancelled']);
    expect(OrderStatusFlow.canMove('preparing', 'completed'), isTrue);
    expect(OrderStatusFlow.next('cancelled'), isEmpty);
  });
}
