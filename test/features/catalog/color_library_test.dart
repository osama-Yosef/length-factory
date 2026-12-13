import 'dart:math';

import 'package:dartz/dartz.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:length_factory/core/errors/failures.dart';
import 'package:length_factory/core/services/image_upload_service.dart';
import 'package:length_factory/features/catalog/data/models/color_library_mapper.dart';
import 'package:length_factory/features/catalog/domain/entities/catalog_entities.dart';
import 'package:length_factory/features/catalog/domain/repositories/catalog_repository.dart';
import 'package:length_factory/features/catalog/domain/usecases/catalog_usecases.dart';
import 'package:length_factory/features/catalog/presentation/cubit/color_library_cubit.dart';
import 'package:length_factory/features/catalog/presentation/cubit/model_editor_cubit.dart';
import 'package:mocktail/mocktail.dart';

import 'model_rules_test.dart' show valid;

class _Repo extends Mock implements CatalogRepository {}

class _Uploader extends Mock implements SignedImageUploader {}

const _white = ColorOption(id: 'bWhite', name: 'ابيض', hex: '#FFFFFF');
const _gold = ColorOption(id: 'bGold', name: 'دهبي', hex: '#C9A227', surchargeCents: 15000);
const _blue = ColorOption(id: 'aBlue', name: 'لبني', hex: '#3B82F6');
const _red = ColorOption(id: 'aRed', name: 'احمر', hex: '#B91C1C');
const _library = ColorLibrary(bodyColors: [_white, _gold], accessoryColors: [_blue, _red]);

void main() {
  group('ColorLibrary.merge', () {
    test('adds the library colours a model does not have, switched on', () {
      final merged = ColorLibrary.merge(const [], [_white, _gold.copyWith(isActive: false)]);
      expect(merged.map((c) => c.id), ['bWhite', 'bGold']);
      expect(merged.every((c) => c.isActive), isTrue);
      expect(merged.last.surchargeCents, 15000);
    });

    test('keeps the model own colours as they are (off stays off, own surcharge stays)', () {
      final own = _white.copyWith(isActive: false, surchargeCents: 500);
      final merged = ColorLibrary.merge([own], [_white, _gold]);
      expect(merged, [own, _gold]);
    });

    test('a colour added by hand with the same name and hex is not added twice', () {
      const byHand = ColorOption(id: 'b123', name: ' ابيض ', hex: '#ffffff');
      expect(ColorLibrary.merge([byHand], [_white]), [byHand]);
    });
  });

  group('ColorLibraryMapper', () {
    test('round trip; no on/off state is stored', () {
      final map = ColorLibraryMapper.toMap(_library);
      expect(
          (map['bodyColors'] as List).first, {'id': 'bWhite', 'name': 'ابيض', 'hex': '#FFFFFF', 'surchargeCents': 0});
      expect(ColorLibraryMapper.fromMap(map), _library);
    });

    test('a missing document is an empty library; broken entries are skipped', () {
      expect(ColorLibraryMapper.fromMap(null), ColorLibrary.empty);
      final lib = ColorLibraryMapper.fromMap({
        'bodyColors': [
          {'name': 'no id'},
          'junk',
          {'id': 'b1', 'name': 'اسود', 'hex': '#111111'},
        ],
      });
      expect(lib.bodyColors.single.id, 'b1');
      expect(lib.accessoryColors, isEmpty);
    });
  });

  group('ColorLibraryCubit', () {
    late _Repo repo;
    setUpAll(() => registerFallbackValue(ColorLibrary.empty));
    setUp(() {
      repo = _Repo();
      when(() => repo.getColorLibrary()).thenAnswer((_) async => const Right(_library));
      when(() => repo.saveColorLibrary(any())).thenAnswer((_) async => const Right(unit));
    });

    test('loads, edits and saves', () async {
      final c = ColorLibraryCubit(repo, random: Random(1));
      await c.load();
      expect(c.state.loading, isFalse);
      expect(c.state.library, _library);
      c.addColor(ColorKind.body);
      final added = c.state.library.bodyColors.last;
      c.updateColor(ColorKind.body, added.copyWith(name: 'اسود مطفي', hex: '#1C1C1E'));
      expect(c.state.dirty, isTrue);
      await c.save();
      final saved = verify(() => repo.saveColorLibrary(captureAny())).captured.single as ColorLibrary;
      expect(saved.bodyColors.map((x) => x.name), ['ابيض', 'دهبي', 'اسود مطفي']);
      expect(c.state.dirty, isFalse);
    });

    test('does not save a colour without a name, a bad hex or a repeated name', () async {
      final c = ColorLibraryCubit(repo, random: Random(1));
      await c.load();
      c
        ..addColor(ColorKind.accessory)
        ..updateColor(ColorKind.accessory, c.state.library.accessoryColors.last.copyWith(name: 'لبني'));
      c.addColor(ColorKind.body);
      c.updateColor(ColorKind.body, c.state.library.bodyColors.last.copyWith(name: 'x', hex: 'red'));
      await c.save();
      expect(c.state.errors, contains('اللون "لبني" متكرر في ألوان الكماليات.'));
      expect(c.state.errors, contains('كود اللون "x" لازم يكون زي #1C1C1E.'));
      verifyNever(() => repo.saveColorLibrary(any()));
    });
  });

  group('model editor + factory colours', () {
    late _Repo repo;
    setUpAll(() => registerFallbackValue(const ModelEntity(id: 'x')));
    setUp(() {
      repo = _Repo();
      when(() => repo.newModelId()).thenReturn('new-id');
      when(() => repo.getColorLibrary()).thenAnswer((_) async => const Right(_library));
    });

    ModelEditorCubit make({ModelEntity? existing}) =>
        ModelEditorCubit(repo, SaveModelUseCase(repo), _Uploader(), existing: existing, random: Random(1));

    test('a new model starts with every factory colour switched on', () async {
      final c = make();
      await c.startWithFactoryColors();
      expect(c.state.model.bodyColors, [_white, _gold]);
      expect(c.state.model.accessoryColors, [_blue, _red]);
    });

    test('an existing model is not touched when opened', () async {
      final c = make(existing: valid());
      final before = c.state.model;
      await c.startWithFactoryColors();
      expect(c.state.model, before);
      verifyNever(() => repo.getColorLibrary());
    });

    test('"add missing factory colours" adds only the new ones and says how many', () async {
      final m = valid().copyWith(bodyColors: [_white.copyWith(isActive: false)]);
      final c = make(existing: m);
      await c.addFactoryColors();
      expect(c.state.model.bodyColors.map((x) => '${x.id}:${x.isActive}'), ['bWhite:false', 'bGold:true']);
      expect(c.state.message, contains('اتضاف'));
    });

    test('if the library cannot be read, the new model still opens (colours by hand)', () async {
      when(() => repo.getColorLibrary()).thenAnswer((_) async => const Left(ServerFailure('x')));
      final c = make();
      await c.startWithFactoryColors();
      expect(c.state.model.bodyColors, isEmpty);
      expect(c.state.messageIsError, isTrue);
    });
  });
}
