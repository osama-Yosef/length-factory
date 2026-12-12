import 'dart:async';

import 'package:bloc_test/bloc_test.dart';
import 'package:dartz/dartz.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:length_factory/core/errors/failures.dart';
import 'package:length_factory/features/auth/presentation/cubit/auth_cubit.dart';
import 'package:length_factory/features/auth/presentation/cubit/auth_state.dart';
import 'package:length_factory/features/production/domain/entities/production_order_entity.dart';
import 'package:length_factory/features/production/domain/repositories/production_repository.dart';
import 'package:length_factory/features/production/domain/usecases/production_usecases.dart';
import 'package:length_factory/features/production/presentation/cubit/production_queue_cubit.dart';
import 'package:length_factory/features/production/presentation/screens/production_screen.dart';
import 'package:length_factory/features/production/presentation/widgets/production_order_card.dart';
import 'package:mocktail/mocktail.dart';

class _MockAuth extends Mock implements AuthCubit {}

class _Repo implements ProductionRepository {
  final orders = [
    for (var i = 1; i <= 5; i++)
      ProductionOrderEntity(
        id: 'o$i',
        orderNumber: 'LF-100$i',
        customerName: 'محل رقم $i',
        queuedAt: DateTime(2026, 12, 10, 9, i),
        lines: const [
          ProductionLine(
            modelName: 'طوله ساقط',
            thicknessLabel: '1.5 مم',
            bodyColor: ProductionSwatch(name: 'دهبي', hex: '#D4A017'),
            accessoryColor: ProductionSwatch(name: 'نحاسي', hex: '#B87333'),
            quantity: 2,
          ),
        ],
      ),
  ];
  @override
  Stream<ProductionQueueSnapshot> watchQueue() => Stream.value(ProductionQueueSnapshot(orders));
  @override
  Future<Either<Failure, String>> advanceStep(String orderId, ProductionStep step) async => const Right('welding');
  @override
  Future<Either<Failure, String>> undoStep(String orderId) async => const Right('cutting');
  @override
  Future<Either<Failure, Unit>> setWorkerNote(String orderId, String note) async => const Right(unit);
}

void main() {
  setUpAll(() => initializeDateFormatting('ar'));

  for (final width in [360.0, 800.0, 1280.0, 1920.0]) {
    testWidgets('cards stay inside the screen at ${width.toInt()} px (RTL)', (tester) async {
      tester.view.physicalSize = Size(width, 1000);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);

      final auth = _MockAuth();
      when(() => auth.state).thenReturn(const AuthState.unknown());
      whenListen(auth, const Stream<AuthState>.empty());
      final repo = _Repo();
      final cubit = ProductionQueueCubit(
        WatchProductionQueueUseCase(repo),
        AdvanceProductionStepUseCase(repo),
        UndoProductionStepUseCase(repo),
        SetProductionNoteUseCase(repo),
      )..start();
      addTearDown(cubit.close);

      await tester.pumpWidget(MaterialApp(
        locale: const Locale('ar'),
        home: Directionality(
          textDirection: TextDirection.rtl,
          child: MultiBlocProvider(
            providers: [
              BlocProvider<AuthCubit>.value(value: auth),
              BlocProvider.value(value: cubit),
            ],
            child: const ProductionScreen(),
          ),
        ),
      ));
      await tester.pumpAndSettle();

      final cards = find.byType(ProductionOrderCard);
      expect(cards, findsWidgets);
      for (final e in cards.evaluate()) {
        final r = tester.getRect(find.byWidget(e.widget));
        expect(r.left, greaterThanOrEqualTo(0), reason: 'card starts off-screen at $width');
        expect(r.right, lessThanOrEqualTo(width), reason: 'card ends off-screen at $width (${r.right})');
      }
      expect(tester.takeException(), isNull);
    });
  }
}
