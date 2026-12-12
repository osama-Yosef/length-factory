import 'package:flutter_test/flutter_test.dart';
import 'package:length_factory/features/catalog/data/models/model_mapper.dart';
import 'package:length_factory/features/catalog/domain/entities/catalog_entities.dart';
import 'package:length_factory/features/catalog/domain/entities/model_rules.dart';

const base = ImageRef(publicId: 'length_factory/models/m1/base', width: 1200, height: 900);
const mask = ImageRef(publicId: 'length_factory/models/m1/mask', width: 1200, height: 900);

ModelEntity valid({ModelStatus status = ModelStatus.draft}) => ModelEntity(
      id: 'm1',
      name: 'طوله ساقط',
      type: 'مكواة بخار',
      slug: 'tolo-saqet',
      status: status,
      baseImage: base,
      bodyMask: mask,
      accessoryMask: mask,
      thicknesses: const [ThicknessOption(id: 't1', label: '1 مم', valueMm: 1, priceCents: 15000)],
      bodyColors: const [ColorOption(id: 'b1', name: 'أسود', hex: '#1C1C1E')],
      accessoryColors: const [ColorOption(id: 'a1', name: 'فضي', hex: '#C0C4CA', surchargeCents: 500)],
    );

void main() {
  group('ModelRules.saveErrors', () {
    test('a complete model has no errors', () {
      expect(ModelRules.saveErrors(valid()), isEmpty);
      expect(ModelRules.publishErrors(valid(status: ModelStatus.published)), isEmpty);
    });

    test('needs at least one of each option list', () {
      final e = ModelRules.saveErrors(valid().copyWith(thicknesses: [], bodyColors: [], accessoryColors: []));
      expect(
          e,
          containsAll(
              ['ضيف تخانة واحدة على الأقل.', 'ضيف لون جسم واحد على الأقل.', 'ضيف لون كماليات واحد على الأقل.']));
    });

    test('rejects a bad slug, bad hex, zero price and duplicate ids', () {
      final m = valid().copyWith(
        slug: 'Tolo Saqet',
        thicknesses: const [
          ThicknessOption(id: 't1', label: '1 مم', valueMm: 1, priceCents: 0),
          ThicknessOption(id: 't1', label: '2 مم', valueMm: 2, priceCents: 100),
        ],
        bodyColors: const [ColorOption(id: 'b1', name: 'أسود', hex: 'black')],
      );
      final e = ModelRules.saveErrors(m).join('\n');
      expect(e, contains('slug'));
      expect(e, contains('#1C1C1E'));
      expect(e, contains('أكبر من صفر'));
      expect(e, contains('بنفس الكود'));
    });

    test('masks must match the base image size', () {
      final e =
          ModelRules.saveErrors(valid().copyWith(bodyMask: const ImageRef(publicId: 'x', width: 600, height: 450)));
      expect(e.single, contains('ماسك الجسم'));
    });

    test('a draft may save without images; publishing needs all three', () {
      final draft =
          valid().copyWith(baseImage: ImageRef.empty, bodyMask: ImageRef.empty, accessoryMask: ImageRef.empty);
      expect(ModelRules.saveErrors(draft), isEmpty);
      expect(ModelRules.publishErrors(draft), hasLength(3));
    });

    test('publishing needs an active option of each kind', () {
      final m =
          valid().copyWith(bodyColors: const [ColorOption(id: 'b1', name: 'أسود', hex: '#1C1C1E', isActive: false)]);
      expect(ModelRules.saveErrors(m), isEmpty);
      expect(ModelRules.publishErrors(m).single, contains('شغالين'));
    });

    test('saved options cannot be removed', () {
      expect(ModelRules.canRemoveOption('t:t1', {'t:t1'}), isFalse);
      expect(ModelRules.canRemoveOption('t:t2', {'t:t1'}), isTrue);
    });
  });

  test('mapper round-trips the Firestore shape', () {
    final m = valid().copyWith(
      comboImages: {'b1__a1': const ImageRef(publicId: 'c', width: 10, height: 10)},
      gallery: [const ImageRef(publicId: 'g', width: 5, height: 5)],
    );
    final map = ModelMapper.toMap(m);
    expect(map['nameLower'], 'طوله ساقط');
    expect(map['status'], 'draft');
    expect((map['bodyColors'] as List).first['hex'], '#1C1C1E');
    expect(ModelMapper.fromDoc('m1', map), m);
    expect(m.fromPriceCents, 15000);
  });
}
