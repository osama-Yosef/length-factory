import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:length_factory/features/catalog/domain/entities/catalog_entities.dart';
import 'package:length_factory/features/offers/data/models/offer_mapper.dart';
import 'package:length_factory/features/offers/domain/entities/offer_entity.dart';

final t0 = DateTime(2026, 12, 12, 10);
OfferEntity discount({int value = 10, DiscountType type = DiscountType.percent, List<String> ids = const ['a']}) =>
    OfferEntity(
      id: 'o1',
      kind: OfferKind.discount,
      title: 'خصم الشتا',
      startsAt: t0,
      endsAt: t0.add(const Duration(days: 7)),
      modelIds: ids,
      discountType: type,
      value: value,
    );
OfferEntity bundle(List<BundleItem> items, {int price = 100000}) => OfferEntity(
      id: 'o2',
      kind: OfferKind.bundle,
      title: 'باكدج',
      startsAt: t0,
      endsAt: t0.add(const Duration(days: 1)),
      items: items,
      bundlePriceCents: price,
    );

void main() {
  group('OfferRules', () {
    test('discount: valid, then each broken rule', () {
      expect(OfferRules.errors(discount()), isEmpty);
      expect(OfferRules.errors(discount(value: 91)), ['نسبة الخصم من 1 لـ 90%']);
      expect(OfferRules.errors(discount(value: 0, type: DiscountType.amount)), ['اكتب مبلغ الخصم لكل قطعة']);
      expect(OfferRules.errors(discount(ids: const [])), ['اختار موديل واحد على الأقل للخصم']);
      expect(OfferRules.errors(discount().copyWith(endsAt: t0)), ['تاريخ النهاية لازم يكون بعد تاريخ البداية']);
      expect(OfferRules.errors(discount().copyWith(title: 'x')), isNotEmpty);
    });

    test('bundle: 2..10 distinct models, a price', () {
      const a = BundleItem(modelId: 'a', quantity: 2), b = BundleItem(modelId: 'b');
      expect(OfferRules.errors(bundle(const [a, b])), isEmpty);
      expect(OfferRules.errors(bundle(const [a])), ['الباكدج من 2 لـ 10 موديلات']);
      expect(OfferRules.errors(bundle(const [a, a])).single, contains('متكرر'));
      expect(OfferRules.errors(bundle(const [a, BundleItem(modelId: '')])), ['اختار الموديل في كل بند']);
      expect(OfferRules.errors(bundle(const [a, b], price: 0)), ['اكتب سعر الباكدج']);
    });

    test('phase follows isActive and the clock (end is exclusive)', () {
      final o = discount();
      expect(o.phaseAt(t0.subtract(const Duration(minutes: 1))), OfferPhase.scheduled);
      expect(o.phaseAt(t0), OfferPhase.running);
      expect(o.phaseAt(o.endsAt), OfferPhase.ended);
      expect(o.copyWith(isActive: false).phaseAt(t0), OfferPhase.off);
    });

    test('cheapest parts uses the cheapest active thickness × quantity', () {
      const m = ModelEntity(id: 'a', thicknesses: [
        ThicknessOption(id: 't1', label: '1', valueMm: 1, priceCents: 30000),
        ThicknessOption(id: 't0', label: '0.5', valueMm: .5, priceCents: 10000, isActive: false),
        ThicknessOption(id: 't2', label: '2', valueMm: 2, priceCents: 50000),
      ]);
      const n =
          ModelEntity(id: 'b', thicknesses: [ThicknessOption(id: 't', label: '1', valueMm: 1, priceCents: 20000)]);
      expect(
          OfferRules.cheapestPartsCents(
              bundle(const [BundleItem(modelId: 'a', quantity: 2), BundleItem(modelId: 'b')]), {'a': m, 'b': n}),
          80000);
      expect(
          OfferRules.cheapestPartsCents(bundle(const [BundleItem(modelId: 'x'), BundleItem(modelId: 'b')]), {'b': n}),
          isNull);
    });
  });

  group('OfferMapper', () {
    test('writes only the fields of its kind (the server schema is strict) and reads them back', () {
      final d = OfferMapper.toMap(discount());
      expect(d.keys.toSet(), {'kind', 'title', 'startsAt', 'endsAt', 'isActive', 'modelIds', 'discountType', 'value'});
      expect(d['startsAt'], isA<Timestamp>());
      final b = OfferMapper.toMap(bundle(const [BundleItem(modelId: 'a', quantity: 2), BundleItem(modelId: 'b')]));
      expect(b.keys.toSet(),
          {'kind', 'title', 'startsAt', 'endsAt', 'isActive', 'items', 'bundlePriceCents', 'allowSurcharges'});
      expect(b['items'], [
        {'modelId': 'a', 'quantity': 2},
        {'modelId': 'b', 'quantity': 1},
      ]);
      expect(OfferMapper.fromDoc('o2', b),
          bundle(const [BundleItem(modelId: 'a', quantity: 2), BundleItem(modelId: 'b')]));
      expect(OfferMapper.fromDoc('o1', {...d, 'invalidReason': 'value: x'}).invalidReason, 'value: x');
    });
  });
}
