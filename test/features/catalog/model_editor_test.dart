import 'package:dartz/dartz.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:length_factory/core/di/injection.dart';
import 'package:length_factory/core/services/image_upload_service.dart';
import 'package:length_factory/features/catalog/data/services/auto_masker.dart';
import 'package:length_factory/features/catalog/domain/entities/catalog_entities.dart';
import 'package:length_factory/features/catalog/domain/repositories/catalog_repository.dart';
import 'package:length_factory/features/catalog/domain/usecases/catalog_usecases.dart';
import 'package:length_factory/features/catalog/presentation/screens/model_editor_screen.dart';
import 'package:mocktail/mocktail.dart';

import 'model_rules_test.dart' show valid;

class _Repo extends Mock implements CatalogRepository {}

class _Uploader extends Mock implements SignedImageUploader {}

class _Masker extends Mock implements AutoMasker {}

/// T122 — The model editor screen as the admin uses it.
void main() {
  late _Repo repo;

  setUpAll(() => registerFallbackValue(const ModelEntity(id: 'x')));

  setUp(() async {
    await sl.reset();
    repo = _Repo();
    when(() => repo.newModelId()).thenReturn('new-id');
    when(() => repo.getColorLibrary()).thenAnswer((_) async => const Right(ColorLibrary.empty));
    when(() => repo.isSlugTaken(any(), exceptId: any(named: 'exceptId'))).thenAnswer((_) async => const Right(false));
    when(() => repo.saveModel(any(), isNew: any(named: 'isNew'))).thenAnswer((_) async => const Right(unit));
    sl
      ..registerSingleton<CatalogRepository>(repo)
      ..registerSingleton(SaveModelUseCase(repo))
      ..registerSingleton<SignedImageUploader>(_Uploader())
      ..registerSingleton<AutoMasker>(_Masker());
  });

  tearDown(sl.reset);

  Future<void> pump(WidgetTester tester, {ModelEntity? existing}) async {
    tester.view.physicalSize = const Size(1000, 2400);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(MaterialApp(
      home: Directionality(textDirection: TextDirection.rtl, child: ModelEditorScreen(existing: existing)),
    ));
    await tester.pump();
  }

  testWidgets('a new model opens empty with its sections', (tester) async {
    await pump(tester);
    expect(find.text('موديل جديد'), findsOneWidget);
    expect(find.text('البيانات الأساسية'), findsOneWidget);
    expect(find.text('التخانات'), findsOneWidget);
    expect(find.text('حفظ'), findsOneWidget);
  });

  testWidgets('saving an empty model lists the problems and writes nothing', (tester) async {
    await pump(tester);
    await tester.tap(find.text('حفظ'));
    await tester.pump();
    expect(find.text('محتاج تظبط الحاجات دي:'), findsOneWidget);
    verifyNever(() => repo.saveModel(any(), isNew: any(named: 'isNew')));
  });

  testWidgets('adding a thickness adds a row with name, mm and price fields', (tester) async {
    await pump(tester);
    final before = find.widgetWithText(TextField, 'السعر').evaluate().length;
    await tester.tap(find.text('تخانة'));
    await tester.pump();
    expect(find.widgetWithText(TextField, 'السعر').evaluate().length, before + 1);
  });

  testWidgets('an existing model shows its name and saves as an edit', (tester) async {
    await pump(tester, existing: valid());
    expect(find.text(valid().name), findsWidgets);
    await tester.tap(find.text('حفظ'));
    await tester.pump();
    verify(() => repo.saveModel(any(), isNew: false)).called(1);
  });
}
