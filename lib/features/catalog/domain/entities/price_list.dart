import 'catalog_entities.dart';

/// One price in the factory price list: a thickness and its piece price in pounds.
typedef PriceListPrice = ({String label, double mm, int pounds});

/// A model row of the factory price list.
class PriceListModel {
  final String name;
  final String type;
  final String slug;
  final List<PriceListPrice> prices;

  const PriceListModel({required this.name, required this.type, required this.slug, required this.prices});

  /// The price-list thicknesses as model options (switched on), with fresh ids.
  List<ThicknessOption> thicknesses(String Function() newId) => [
        for (final p in prices) ThicknessOption(id: newId(), label: p.label, valueMm: p.mm, priceCents: p.pounds * 100),
      ];
}

/// How a price-list model compares with the catalog.
enum PriceListMatch { missing, samePrices, differentPrices }

class PriceList {
  PriceList._();

  /// The date printed on the list.
  static const date = '2026/9/20';

  static const _t125 = '1.25 مم', _t15 = '1.5 مم', _t2a = '2 مم كماليات 0.7 مم', _t2b = '2 مم كماليات 1 مم';

  static List<PriceListPrice> _row(int p125, int p15, int p2a, int p2b) => [
        (label: _t125, mm: 1.25, pounds: p125),
        (label: _t15, mm: 1.5, pounds: p15),
        (label: _t2a, mm: 2, pounds: p2a),
        (label: _t2b, mm: 2, pounds: p2b),
      ];

  /// "مصنع الفردوس لتشغيل المعادن", 2026/9/20 (the jumbo 1.25 mm column is left out for now).
  static final models = <PriceListModel>[
    PriceListModel(name: 'طوله ساقط', type: 'ساقط', slug: 'sakit-1', prices: _row(3400, 3800, 5450, 5600)),
    PriceListModel(name: 'طوله جاك', type: 'جاك', slug: 'tola-jack', prices: _row(3500, 4100, 5800, 6000)),
    PriceListModel(name: 'طوله بيانو', type: 'بيانو', slug: 'tola-piano', prices: _row(3550, 4200, 5850, 6200)),
    PriceListModel(name: 'المهندس', type: 'مهندس', slug: 'mohandes', prices: _row(3950, 4900, 6400, 6700)),
    PriceListModel(name: 'الجامبو', type: 'جامبو', slug: 'jumbo', prices: _row(3850, 4550, 6050, 6400)),
    PriceListModel(name: 'المربع', type: 'مربع', slug: 'morabaa', prices: _row(3400, 3800, 5450, 5600)),
  ];

  /// Arabic names compared loosely: no spaces, ة = ه, أ/إ/آ = ا, ى = ي, no leading "ال".
  static String key(String s) {
    var k = s.trim().replaceAll(RegExp(r'\s+'), '');
    k = k.replaceAll('ة', 'ه').replaceAll(RegExp('[أإآ]'), 'ا').replaceAll('ى', 'ي');
    return k.startsWith('ال') ? k.substring(2) : k;
  }

  /// The catalog model a price-list row stands for: same slug, else same name.
  static ModelEntity? find(PriceListModel p, List<ModelEntity> catalog) {
    for (final m in catalog) {
      if (m.slug == p.slug) return m;
    }
    for (final m in catalog) {
      if (key(m.name) == key(p.name)) return m;
    }
    return null;
  }

  /// Same prices = the model's switched-on piece prices, sorted, equal the list's.
  static PriceListMatch compare(PriceListModel p, ModelEntity? m) {
    if (m == null) return PriceListMatch.missing;
    final have = [
      for (final t in m.thicknesses)
        if (t.isActive) t.priceCents
    ]..sort();
    final want = [for (final x in p.prices) x.pounds * 100]..sort();
    if (have.length != want.length) return PriceListMatch.differentPrices;
    for (var i = 0; i < have.length; i++) {
      if (have[i] != want[i]) return PriceListMatch.differentPrices;
    }
    return PriceListMatch.samePrices;
  }

  /// A new draft for a missing model: the list's thicknesses and every factory colour.
  static ModelEntity draft(PriceListModel p,
          {required String id,
          required int sortOrder,
          required ColorLibrary colors,
          required String Function() newId}) =>
      ModelEntity(
        id: id,
        name: p.name,
        type: p.type,
        slug: p.slug,
        status: ModelStatus.draft,
        thicknesses: p.thicknesses(newId),
        bodyColors: [for (final c in colors.bodyColors) c.copyWith(isActive: true)],
        accessoryColors: [for (final c in colors.accessoryColors) c.copyWith(isActive: true)],
        sortOrder: sortOrder,
      );
}
