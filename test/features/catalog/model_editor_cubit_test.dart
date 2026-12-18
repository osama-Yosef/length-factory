import 'dart:math';

import 'package:dartz/dartz.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:length_factory/core/errors/failures.dart';
import 'package:length_factory/core/services/image_upload_service.dart';
import 'package:length_factory/features/catalog/data/services/auto_masker.dart';
import 'package:length_factory/features/catalog/domain/entities/catalog_entities.dart';
import 'package:length_factory/features/catalog/domain/repositories/catalog_repository.dart';
import 'package:length_factory/features/catalog/domain/usecases/catalog_usecases.dart';
import 'package:length_factory/features/catalog/presentation/cubit/model_editor_cubit.dart';
import 'package:mocktail/mocktail.dart';

import 'model_rules_test.dart' show valid;

class _Repo extends Mock implements CatalogRepository {}

class _Uploader extends Mock implements SignedImageUploader {}

class _Masker extends Mock implements AutoMasker {}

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
    when(() => repo.getColorLibrary()).thenAnswer((_) async => const Right(ColorLibrary.empty));
    when(() => repo.isSlugTaken(any(), exceptId: any(named: 'exceptId'))).thenAnswer((_) async => const Right(false));
    when(() => repo.saveModel(any(), isNew: any(named: 'isNew'))).thenAnswer((_) async => const Right(unit));
  });

  ModelEditorCubit make({ModelEntity? existing, AutoMasker? masker}) =>
      ModelEditorCubit(repo, SaveModelUseCase(repo), uploader, existing: existing, random: Random(1), masker: masker);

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

  test('a new photo of another size drops the old masks (the stand-in drawing\'s, say)', () async {
    when(() => uploader.upload(
            filePath: any(named: 'filePath'), purpose: any(named: 'purpose'), modelId: any(named: 'modelId')))
        .thenAnswer((_) async => const Right(ImageRef(publicId: 'photo', width: 1600, height: 1200)));
    final c = make(existing: valid());
    await c.uploadImage(const BaseImageSlot(), 'photo.jpg');
    expect(c.state.model.baseImage.publicId, 'photo');
    expect(c.state.model.bodyMask.isEmpty && c.state.model.accessoryMask.isEmpty, isTrue);
  });

  test('a new photo of the same size keeps the masks', () async {
    when(() => uploader.upload(
            filePath: any(named: 'filePath'), purpose: any(named: 'purpose'), modelId: any(named: 'modelId')))
        .thenAnswer((_) async => const Right(ImageRef(publicId: 'photo', width: 1200, height: 900)));
    final c = make(existing: valid());
    await c.uploadImage(const BaseImageSlot(), 'photo.jpg');
    expect(c.state.model.bodyMask, valid().bodyMask);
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

  group('defaults when saving', () {
    const autoBody = ImageRef(publicId: 'auto-body', width: 1200, height: 900);
    const autoAcc = ImageRef(publicId: 'auto-acc', width: 1200, height: 900);
    const autoBase = ImageRef(publicId: 'auto-base', width: 1200, height: 900);
    late _Masker masker;

    setUp(() {
      masker = _Masker();
      when(() => masker.fill(any()))
          .thenAnswer((_) async => const Right((base: autoBase, body: autoBody, accessory: autoAcc)));
    });

    test('a published model with a photo and no masks gets them made from its paint', () async {
      final noMasks =
          valid(status: ModelStatus.published).copyWith(bodyMask: ImageRef.empty, accessoryMask: ImageRef.empty);
      final c = make(existing: noMasks, masker: masker);
      await c.save();
      expect(c.state.saved, isTrue);
      expect(c.state.model.bodyMask, autoBody);
      expect(c.state.model.accessoryMask, autoAcc);
      expect(c.state.model.baseImage, autoBase, reason: 'the base with the paint turned grey');
      final saved =
          verify(() => repo.saveModel(captureAny(), isNew: any(named: 'isNew'))).captured.single as ModelEntity;
      expect(saved.bodyMask, autoBody);
    });

    test('masks the admin uploaded are left alone', () async {
      final c = make(existing: valid(status: ModelStatus.published), masker: masker);
      await c.save();
      expect(c.state.saved, isTrue);
      verifyNever(() => masker.fill(any()));
    });

    test('published with no photo: the stand-in drawing is put in its place', () async {
      const dBase = ImageRef(publicId: 'd-base', width: 1291, height: 811);
      const dBody = ImageRef(publicId: 'd-body', width: 1291, height: 811);
      const dAcc = ImageRef(publicId: 'd-acc', width: 1291, height: 811);
      when(() => masker.fillDefault(any()))
          .thenAnswer((_) async => const Right((base: dBase, body: dBody, accessory: dAcc)));
      final noPhoto = valid(status: ModelStatus.published)
          .copyWith(baseImage: ImageRef.empty, bodyMask: ImageRef.empty, accessoryMask: ImageRef.empty);
      final c = make(existing: noPhoto, masker: masker);
      await c.save();
      expect(c.state.saved, isTrue);
      final saved =
          verify(() => repo.saveModel(captureAny(), isNew: any(named: 'isNew'))).captured.single as ModelEntity;
      expect((saved.baseImage, saved.bodyMask, saved.accessoryMask), (dBase, dBody, dAcc));
      verifyNever(() => masker.fill(any()));
    });

    test('a draft with no photo saves as it is', () async {
      final noPhoto =
          valid().copyWith(baseImage: ImageRef.empty, bodyMask: ImageRef.empty, accessoryMask: ImageRef.empty);
      final c = make(existing: noPhoto, masker: masker);
      await c.save();
      expect(c.state.saved, isTrue);
      verifyNever(() => masker.fillDefault(any()));
      verifyNever(() => masker.fill(any()));
    });

    test('no masker (tests, old setups): publishing still asks for the photo', () async {
      final noPhoto = valid(status: ModelStatus.published)
          .copyWith(baseImage: ImageRef.empty, bodyMask: ImageRef.empty, accessoryMask: ImageRef.empty);
      final c = make(existing: noPhoto);
      await c.save();
      expect(c.state.saved, isFalse);
      expect(c.state.errors.first, startsWith('ارفع الصورة الأساسية قبل النشر'));
    });

    test('when making the masks fails, nothing is saved and the reason is shown', () async {
      when(() => masker.fill(any())).thenAnswer((_) async => const Left(ServerFailure('مفيش نت')));
      final noMasks =
          valid(status: ModelStatus.published).copyWith(bodyMask: ImageRef.empty, accessoryMask: ImageRef.empty);
      final c = make(existing: noMasks, masker: masker);
      await c.save();
      expect(c.state.saved, isFalse);
      expect(c.state.saving, isFalse);
      expect(c.state.errors.single, 'مفيش نت');
      verifyNever(() => repo.saveModel(any(), isNew: any(named: 'isNew')));
    });

    test('a model with no colours gets the factory colours', () async {
      const white = ColorOption(id: 'lw', name: 'أبيض', hex: '#FFFFFF');
      const red = ColorOption(id: 'lr', name: 'أحمر', hex: '#C62828');
      when(() => repo.getColorLibrary())
          .thenAnswer((_) async => const Right(ColorLibrary(bodyColors: [white], accessoryColors: [red])));
      final c = make(existing: valid().copyWith(bodyColors: const [], accessoryColors: const []));
      await c.save();
      expect(c.state.saved, isTrue);
      expect(c.state.model.bodyColors, [white]);
      expect(c.state.model.accessoryColors, [red]);
    });
  });
}
