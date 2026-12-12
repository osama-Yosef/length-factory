import 'dart:math';

import 'package:dartz/dartz.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:length_factory/core/errors/failures.dart';
import 'package:length_factory/core/services/image_upload_service.dart';
import 'package:length_factory/features/catalog/domain/entities/catalog_entities.dart';
import 'package:length_factory/features/catalog/domain/repositories/catalog_repository.dart';
import 'package:length_factory/features/catalog/domain/usecases/catalog_usecases.dart';
import 'package:length_factory/features/catalog/presentation/cubit/model_editor_cubit.dart';
import 'package:mocktail/mocktail.dart';

import 'model_rules_test.dart' show valid;

class _Repo extends Mock implements CatalogRepository {}

class _Uploader extends Mock implements SignedImageUploader {}

void main() {
  late _Repo repo;
  late _Uploader uploader;

  setUpAll(() {
    registerFallbackValue(const ModelEntity(id: 'x'));
    registerFallbackValue(UploadPurpose.base);
  });

  setUp(() {
    repo = _Repo();
    uploader = _Uploader();
    when(() => repo.newModelId()).thenReturn('new-id');
    when(() => repo.isSlugTaken(any(), exceptId: any(named: 'exceptId'))).thenAnswer((_) async => const Right(false));
    when(() => repo.saveModel(any(), isNew: any(named: 'isNew'))).thenAnswer((_) async => const Right(unit));
  });

  ModelEditorCubit make({ModelEntity? existing}) =>
      ModelEditorCubit(repo, SaveModelUseCase(repo), uploader, existing: existing, random: Random(1));

  test('a new model gets its id up front, so images can upload into its folder', () {
    final c = make();
    expect(c.state.isNew, isTrue);
    expect(c.state.model.id, 'new-id');
  });

  test('new options get unique ids and can be removed', () {
    final c = make()
      ..addThickness()
      ..addThickness();
    final ids = c.state.model.thicknesses.map((t) => t.id).toList();
    expect(ids.toSet(), hasLength(2));
    c.removeThickness(ids.first);
    expect(c.state.model.thicknesses.map((t) => t.id), [ids.last]);
  });

  test('a saved option is switched off instead of removed', () {
    final c = make(existing: valid());
    c.removeColor(ColorKind.body, 'b1');
    expect(c.state.model.bodyColors.single.isActive, isFalse);
    expect(c.state.message, contains('اتقفل'));
  });

  test('removing a new colour drops its combo photos', () {
    final c = make(existing: valid())..addColor(ColorKind.body);
    final newId = c.state.model.bodyColors.last.id;
    final key = ModelEntity.comboKey(newId, 'a1');
    when(() => uploader.upload(
            filePath: any(named: 'filePath'), purpose: any(named: 'purpose'), modelId: any(named: 'modelId')))
        .thenAnswer((_) async => const Right(ImageRef(publicId: 'c', width: 1, height: 1)));
    return c.uploadImage(ComboSlot(key), 'f.jpg').then((_) {
      expect(c.state.model.comboImages.keys, contains(key));
      c.removeColor(ColorKind.body, newId);
      expect(c.state.model.comboImages.keys, isNot(contains(key)));
    });
  });

  test('a mask of a different size is refused before upload', () async {
    when(() => uploader.sizeOf(any())).thenAnswer((_) async => (width: 600, height: 450));
    final c = make(existing: valid());
    await c.uploadImage(const MaskSlot(ColorKind.body), 'mask.png');
    expect(c.state.messageIsError, isTrue);
    expect(c.state.message, contains('600×450'));
    verifyNever(() => uploader.upload(
        filePath: any(named: 'filePath'), purpose: any(named: 'purpose'), modelId: any(named: 'modelId')));
  });

  test('a mask of the right size uploads into the model folder', () async {
    when(() => uploader.sizeOf(any())).thenAnswer((_) async => (width: 1200, height: 900));
    when(() => uploader.upload(
            filePath: any(named: 'filePath'), purpose: any(named: 'purpose'), modelId: any(named: 'modelId')))
        .thenAnswer((_) async => const Right(ImageRef(publicId: 'new-mask', width: 1200, height: 900)));
    final c = make(existing: valid());
    await c.uploadImage(const MaskSlot(ColorKind.accessory), 'mask.png');
    expect(c.state.model.accessoryMask.publicId, 'new-mask');
    verify(() => uploader.upload(filePath: 'mask.png', purpose: UploadPurpose.mask, modelId: 'm1')).called(1);
  });

  test('save shows every problem and does not write', () async {
    final c = make();
    await c.save();
    expect(c.state.errors, isNotEmpty);
    expect(c.state.saved, isFalse);
    verifyNever(() => repo.saveModel(any(), isNew: any(named: 'isNew')));
  });

  test('publishing without images is blocked', () async {
    final c = make(
        existing: valid().copyWith(baseImage: ImageRef.empty, bodyMask: ImageRef.empty, accessoryMask: ImageRef.empty))
      ..setStatus(ModelStatus.published);
    await c.save();
    expect(c.state.errors.join(), contains('الصورة الأساسية'));
    verifyNever(() => repo.saveModel(any(), isNew: any(named: 'isNew')));
  });

  test('a taken slug is refused', () async {
    when(() => repo.isSlugTaken('tolo-saqet', exceptId: 'm1')).thenAnswer((_) async => const Right(true));
    final c = make(existing: valid());
    await c.save();
    expect(c.state.errors.single, contains('مستخدم'));
    verifyNever(() => repo.saveModel(any(), isNew: any(named: 'isNew')));
  });

  test('a valid model saves and the editor closes', () async {
    final c = make(existing: valid());
    await c.save();
    expect(c.state.saved, isTrue);
    verify(() => repo.saveModel(valid(), isNew: false)).called(1);
  });

  test('a save failure is shown', () async {
    when(() => repo.saveModel(any(), isNew: any(named: 'isNew')))
        .thenAnswer((_) async => const Left(ServerFailure('مفيش صلاحية')));
    final c = make(existing: valid());
    await c.save();
    expect(c.state.saved, isFalse);
    expect(c.state.errors.single, 'مفيش صلاحية');
  });
}
