import 'dart:math';

import 'package:dartz/dartz.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:length_factory/core/errors/failures.dart';
import 'package:length_factory/features/catalog/domain/entities/catalog_entities.dart';
import 'package:length_factory/features/catalog/domain/entities/model_rules.dart';
import 'package:length_factory/features/catalog/domain/entities/price_list.dart';
import 'package:length_factory/features/catalog/domain/repositories/catalog_repository.dart';
import 'package:length_factory/features/catalog/domain/usecases/catalog_usecases.dart';
import 'package:length_factory/features/catalog/presentation/cubit/price_list_cubit.dart';
import 'package:mocktail/mocktail.dart';

class _Repo extends Mock implements CatalogRepository {}

const _white = ColorOption(id: 'b1', name: 'ابيض', hex: '#FFFFFF', isActive: false);
const _red = ColorOption(id: 'a1', name: 'احمر', hex: '#C62828');
const _lib = ColorLibrary(bodyColors: [_white], accessoryColors: [_red]);

/// The live ساقط: the list's prices with its own labels and ids.
const _sakit = ModelEntity(
  id: 'm-sakit',
  name: 'طوله ساقط',
  type: 'ساقط',
  slug: 'sakit-1',
  status: ModelStatus.published,
  thicknesses: [
    ThicknessOption(id: 'tject37', label: '1.25مم', valueMm: 1.25, priceCents: 340000),
    ThicknessOption(id: 'tv01i5b', label: '1.5مم', valueMm: 1.5, priceCents: 380000),
    ThicknessOption(id: 'tdbeow0', label: '2 كمليات 0.7 مم', valueMm: 2, priceCents: 545000),
    ThicknessOption(id: 'tq6miou', label: '2 كمليات 1مم', valueMm: 2, priceCents: 560000),
  ],
  bodyColors: [_white],
  accessoryColors: [_red],
  sortOrder: 3,
);

PriceListModel _list(String slug) => PriceList.models.firstWhere((p) => p.slug == slug);

void main() {
  group('the price list', () {
    test('has the six models of 2026/9/20 with four prices each, in pounds', () {
      expect(
          PriceList.models.map((p) => p.name), ['طوله ساقط', 'طوله جاك', 'طوله بيانو', 'المهندس', 'الجامبو', 'المربع']);
      expect(PriceList.models.every((p) => p.prices.length == 4), isTrue);
      expect(_list('mohandes').prices.map((x) => x.pounds), [3950, 4900, 6400, 6700]);
      expect(_list('tola-jack').prices.map((x) => x.pounds), [3500, 4100, 5800, 6000]);
      expect(_list('tola-piano').prices.map((x) => x.pounds), [3550, 4200, 5850, 6200]);
      expect(_list('jumbo').prices.map((x) => x.pounds), [3850, 4550, 6050, 6400]);
      expect(_list('morabaa').prices.map((x) => x.pounds), [3400, 3800, 5450, 5600]);
    });

    test('finds a model by slug, or by its name written loosely', () {
      expect(PriceList.find(_list('sakit-1'), [_sakit]), _sakit);
      const jack = ModelEntity(id: 'j', name: 'طولة جاك', slug: 'jack');
      expect(PriceList.find(_list('tola-jack'), [jack]), jack);
      const mohandes = ModelEntity(id: 'h', name: 'مهندس', slug: 'eng');
      expect(PriceList.find(_list('mohandes'), [mohandes]), mohandes);
      expect(PriceList.find(_list('tola-piano'), [_sakit, jack]), isNull);
    });

    test('compares the switched-on prices only', () {
      expect(PriceList.compare(_list('sakit-1'), _sakit), PriceListMatch.samePrices);
      expect(PriceList.compare(_list('sakit-1'), null), PriceListMatch.missing);
      final dearer = _sakit.copyWith(thicknesses: [
        ..._sakit.thicknesses.take(3),
        const ThicknessOption(id: 'tq6miou', label: '2 كمليات 1مم', valueMm: 2, priceCents: 580000),
      ]);
      expect(PriceList.compare(_list('sakit-1'), dearer), PriceListMatch.differentPrices);
      final withOff = _sakit.copyWith(thicknesses: [
        ..._sakit.thicknesses,
        const ThicknessOption(id: 'old', label: '1 مم', valueMm: 1, priceCents: 1, isActive: false),
      ]);
      expect(PriceList.compare(_list('sakit-1'), withOff), PriceListMatch.samePrices);
    });

    test('a draft passes the save rules, with every factory colour switched on', () {
      var n = 0;
      final d = PriceList.draft(_list('mohandes'), id: 'new', sortOrder: 4, colors: _lib, newId: () => 't${n++}');
      expect(ModelRules.saveErrors(d), isEmpty);
      expect(d.status, ModelStatus.draft);
      expect(d.thicknesses.map((t) => t.priceCents), [395000, 490000, 640000, 670000]);
      expect(d.thicknesses.map((t) => t.id).toSet().length, 4);
      expect(d.bodyColors.single.isActive, isTrue);
    });
  });

  group('PriceListCubit', () {
    late _Repo repo;
    late PriceListCubit c;
    var ids = 0;

    setUpAll(() => registerFallbackValue(const ModelEntity(id: 'x')));

    setUp(() {
      repo = _Repo();
      ids = 0;
      when(() => repo.newModelId()).thenAnswer((_) => 'new${ids++}');
      when(() => repo.getColorLibrary()).thenAnswer((_) async => const Right(_lib));
      when(() => repo.isSlugTaken(any(), exceptId: any(named: 'exceptId'))).thenAnswer((_) async => const Right(false));
      when(() => repo.saveModel(any(), isNew: any(named: 'isNew'))).thenAnswer((_) async => const Right(unit));
      c = PriceListCubit(repo, SaveModelUseCase(repo), random: Random(1));
    });

    test('adds the five missing models as drafts after the catalog, leaving ساقط alone', () async {
      await c.addMissing([_sakit]);
      final saved = verify(() => repo.saveModel(captureAny(), isNew: true)).captured.cast<ModelEntity>();
      expect(saved.map((m) => m.slug), ['tola-jack', 'tola-piano', 'mohandes', 'jumbo', 'morabaa']);
      expect(saved.map((m) => m.sortOrder), [4, 5, 6, 7, 8]);
      expect(saved.every((m) => m.status == ModelStatus.draft), isTrue);
      expect(c.state.busy, isFalse);
      expect(c.state.messageIsError, isFalse);
      expect(c.state.message, contains('5'));
    });

    test('nothing missing: nothing saved', () async {
      final all = [for (final p in PriceList.models) ModelEntity(id: p.slug, name: p.name, slug: p.slug)];
      await c.addMissing(all);
      verifyNever(() => repo.saveModel(any(), isNew: any(named: 'isNew')));
    });

    test('no factory colours: asks for them first and saves nothing', () async {
      when(() => repo.getColorLibrary()).thenAnswer((_) async => const Right(ColorLibrary.empty));
      await c.addMissing([]);
      verifyNever(() => repo.saveModel(any(), isNew: any(named: 'isNew')));
      expect(c.state.messageIsError, isTrue);
      expect(c.state.busy, isFalse);
    });

    test('a failed save stops and says how many were added', () async {
      var calls = 0;
      when(() => repo.saveModel(any(), isNew: any(named: 'isNew')))
          .thenAnswer((_) async => calls++ == 1 ? const Left(ServerFailure('مفيش نت')) : const Right(unit));
      await c.addMissing([_sakit]);
      expect(c.state.messageIsError, isTrue);
      expect(c.state.message, contains('اتضاف 1'));
      expect(c.state.message, contains('مفيش نت'));
    });

    test('updating prices keeps thickness ids in order and switches extras off', () async {
      // A draft: the publish rules (photos and masks) are tested elsewhere.
      final m = _sakit.copyWith(status: ModelStatus.draft, thicknesses: [
        ..._sakit.thicknesses.map((t) => t.copyWith(priceCents: t.priceCents + 10000)),
        const ThicknessOption(id: 'extra', label: '1 مم', valueMm: 1, priceCents: 300000),
      ]);
      await c.updatePrices(_list('sakit-1'), m);
      final saved = verify(() => repo.saveModel(captureAny(), isNew: false)).captured.single as ModelEntity;
      expect(saved.thicknesses.map((t) => t.id), ['tject37', 'tv01i5b', 'tdbeow0', 'tq6miou', 'extra']);
      expect(saved.thicknesses.take(4).map((t) => t.priceCents), [340000, 380000, 545000, 560000]);
      expect(saved.thicknesses.last.isActive, isFalse);
      expect(PriceList.compare(_list('sakit-1'), saved), PriceListMatch.samePrices);
    });
  });
}
