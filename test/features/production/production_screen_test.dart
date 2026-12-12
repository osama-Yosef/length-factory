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
import 'package:mocktail/mocktail.dart';

class _MockAuth extends Mock implements AuthCubit {}

/// Records which steps the screen asked the server to record.
class _Repo implements ProductionRepository {
  final queue = StreamController<ProductionQueueSnapshot>.broadcast();
  final advanced = <(String, ProductionStep)>[];

  @override
  Stream<ProductionQueueSnapshot> watchQueue() => queue.stream;
  @override
  Future<Either<Failure, String>> advanceStep(String orderId, ProductionStep step) async {
    advanced.add((orderId, step));
    return const Right('in_production');
  }

  @override
  Future<Either<Failure, String>> undoStep(String orderId) async => const Right('in_production');
  @override
  Future<Either<Failure, Unit>> setWorkerNote(String orderId, String note) async => const Right(unit);
}

const _line = ProductionLine(
  modelName: 'طوله ساقط',
  thicknessLabel: '1.5 مم',
  bodyColor: ProductionSwatch(name: 'دهبي', hex: '#D4A017'),
  accessoryColor: ProductionSwatch(name: 'نحاسي', hex: '#B87333'),
  quantity: 4,
);

final _order = ProductionOrderEntity(
  id: 'o1',
  orderNumber: 'LF-1001',
  customerName: 'محل الأمل',
  queuedAt: DateTime(2026, 12, 10, 9),
  lines: const [_line],
);

/// T122 — The whole factory screen (not just one card): no price anywhere, only the
/// next step can be pressed, and nothing can be pressed offline.
void main() {
  setUpAll(() => initializeDateFormatting('ar'));

  late _Repo repo;
  late ProductionQueueCubit cubit;
  var now = DateTime(2026, 12, 10, 10);

  Future<void> pump(WidgetTester tester, {bool offline = false}) async {
    tester.view.physicalSize = const Size(1280, 1000);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);

    final auth = _MockAuth();
    when(() => auth.state).thenReturn(const AuthState.unknown());
    whenListen(auth, const Stream<AuthState>.empty());
    repo = _Repo();
    cubit = ProductionQueueCubit(
      WatchProductionQueueUseCase(repo),
      AdvanceProductionStepUseCase(repo),
      UndoProductionStepUseCase(repo),
      SetProductionNoteUseCase(repo),
      clock: () => now,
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
    repo.queue.add(ProductionQueueSnapshot([_order], fromCache: offline));
    await tester.pumpAndSettle();
  }

  testWidgets('shows customer, quantities and colours, and no price text anywhere', (tester) async {
    await pump(tester);
    expect(find.text('محل الأمل'), findsOneWidget);
    expect(find.text('جسم: دهبي'), findsOneWidget);
    expect(find.text('كماليات: نحاسي'), findsOneWidget);

    final allText = tester.widgetList<Text>(find.byType(Text)).map((t) => t.data ?? t.textSpan?.toPlainText() ?? '');
    for (final t in allText) {
      expect(t, isNot(contains('ج.م')), reason: 'price shown: "$t"');
      expect(t, isNot(contains('سعر')), reason: 'price shown: "$t"');
      expect(t, isNot(contains('EGP')), reason: 'price shown: "$t"');
    }
  });

  testWidgets('steps go in order: only "تم التقطيع" is pressable first', (tester) async {
    await pump(tester);
    await tester.tap(find.text('تم الرش'));
    await tester.tap(find.text('تم اللحام'));
    await tester.pump();
    expect(repo.advanced, isEmpty);

    await tester.tap(find.text('تم التقطيع'));
    await tester.pump();
    expect(repo.advanced, [('o1', ProductionStep.cut)]);
    // The 5-minute undo window ticks every second: let it run out before the test ends.
    now = now.add(const Duration(minutes: 6));
    await tester.pump(const Duration(seconds: 2));
  });

  testWidgets('offline: a banner explains, and no step can be pressed', (tester) async {
    await pump(tester, offline: true);
    expect(find.textContaining('مفيش اتصال بالإنترنت'), findsOneWidget);
    await tester.tap(find.text('تم التقطيع'));
    await tester.pump();
    expect(repo.advanced, isEmpty);
  });
}
