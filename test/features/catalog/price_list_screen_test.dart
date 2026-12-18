import 'package:dartz/dartz.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:length_factory/core/di/injection.dart';
import 'package:length_factory/features/catalog/domain/entities/catalog_entities.dart';
import 'package:length_factory/features/catalog/domain/repositories/catalog_repository.dart';
import 'package:length_factory/features/catalog/domain/usecases/catalog_usecases.dart';
import 'package:length_factory/features/catalog/presentation/cubit/admin_models_cubit.dart';
import 'package:length_factory/features/catalog/presentation/screens/price_list_screen.dart';
import 'package:mocktail/mocktail.dart';

class _Repo extends Mock implements CatalogRepository {}

const _sakit = ModelEntity(
  id: 'm-sakit',
  name: 'طوله ساقط',
  slug: 'sakit-1',
  status: ModelStatus.published,
  thicknesses: [
    ThicknessOption(id: 't1', label: '1.25مم', valueMm: 1.25, priceCents: 340000),
    ThicknessOption(id: 't2', label: '1.5مم', valueMm: 1.5, priceCents: 380000),
    ThicknessOption(id: 't3', label: '2 كمليات 0.7 مم', valueMm: 2, priceCents: 545000),
    ThicknessOption(id: 't4', label: '2 كمليات 1مم', valueMm: 2, priceCents: 560000),
  ],
);

void main() {
  late _Repo repo;

  setUpAll(() => registerFallbackValue(const ModelEntity(id: 'x')));

  setUp(() async {
    await sl.reset();
    repo = _Repo();
    var n = 0;
    when(() => repo.watchModels()).thenAnswer((_) => Stream.value([_sakit]));
    when(() => repo.newModelId()).thenAnswer((_) => 'new${n++}');
    when(() => repo.getColorLibrary()).thenAnswer((_) async => const Right(ColorLibrary(
          bodyColors: [ColorOption(id: 'b1', name: 'ابيض', hex: '#FFFFFF')],
          accessoryColors: [ColorOption(id: 'a1', name: 'احمر', hex: '#C62828')],
        )));
    when(() => repo.isSlugTaken(any(), exceptId: any(named: 'exceptId'))).thenAnswer((_) async => const Right(false));
    when(() => repo.saveModel(any(), isNew: any(named: 'isNew'))).thenAnswer((_) async => const Right(unit));
    sl
      ..registerSingleton<CatalogRepository>(repo)
      ..registerSingleton(SaveModelUseCase(repo));
  });

  tearDown(sl.reset);

  testWidgets('shows the list against the catalog and adds the missing models', (tester) async {
    tester.view.physicalSize = const Size(1000, 2600);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(MaterialApp(
      home: Directionality(
        textDirection: TextDirection.rtl,
        child: BlocProvider(
          create: (_) => AdminModelsCubit(WatchModelsUseCase(repo))..watch(),
          child: const PriceListScreen(),
        ),
      ),
    ));
    await tester.pump();

    expect(find.text('موجود والأسعار زي القايمة'), findsOneWidget);
    expect(find.text('مش موجود'), findsNWidgets(5));
    expect(find.text('1.25 مم: 3950 ج'), findsOneWidget, reason: 'المهندس');

    await tester.tap(find.text('ضيف الناقص كمسودات (5)'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('ضيفهم'));
    await tester.pumpAndSettle();

    verify(() => repo.saveModel(any(), isNew: true)).called(5);
    expect(find.textContaining('اتضاف 5 موديل كمسودة'), findsOneWidget);
  });
}
