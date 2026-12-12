/// T053 / T132 — Dart port of `packages/shared/src/pricing.ts`.
/// Spark plan (research R18): this is the price that is CHARGED. The admin app computes
/// it at approval; the website shows the TypeScript copy as an estimate. Both are checked
/// against the same fixtures (`packages/shared/test/fixtures/pricing-cases.json`), so a
/// change in one without the other fails a test.
///
///   unitPrice = thickness.priceCents + bodyColor.surchargeCents + accessoryColor.surchargeCents
///   one offer per line, the biggest discount wins; percent capped at 90%;
///   bundle unit = bundlePriceCents (+ color surcharges when allowSurcharges).
library;

class PricingError implements Exception {
  /// NOT_FOUND | OPTION_UNAVAILABLE | OFFER_EXPIRED | INVALID_INPUT
  final String reason;
  const PricingError(this.reason);

  @override
  String toString() => 'PricingError($reason)';
}

class PriceOption {
  final String id;
  final int cents; // thickness price or color surcharge
  final bool isActive;
  const PriceOption(this.id, this.cents, this.isActive);
}

class PricedModel {
  final String id;
  final String name;
  final List<PriceOption> thicknesses;
  final List<PriceOption> bodyColors;
  final List<PriceOption> accessoryColors;

  const PricedModel({
    required this.id,
    required this.name,
    required this.thicknesses,
    required this.bodyColors,
    required this.accessoryColors,
  });

  factory PricedModel.fromMap(Map<String, dynamic> m) {
    List<PriceOption> opts(String key, String centsKey) => (m[key] as List<dynamic>)
        .map((e) => e as Map<String, dynamic>)
        .map((o) => PriceOption(o['id'] as String, (o[centsKey] as num).toInt(), o['isActive'] as bool))
        .toList();
    return PricedModel(
      id: m['id'] as String,
      name: m['name'] as String,
      thicknesses: opts('thicknesses', 'priceCents'),
      bodyColors: opts('bodyColors', 'surchargeCents'),
      accessoryColors: opts('accessoryColors', 'surchargeCents'),
    );
  }
}

class Selection {
  final String modelId;
  final String thicknessId;
  final String bodyColorId;
  final String accessoryColorId;
  const Selection(this.modelId, this.thicknessId, this.bodyColorId, this.accessoryColorId);

  factory Selection.fromMap(Map<String, dynamic> m) => Selection(
        m['modelId'] as String,
        m['thicknessId'] as String,
        m['bodyColorId'] as String,
        m['accessoryColorId'] as String,
      );
}

sealed class Offer {
  final String id;
  final DateTime startsAt;
  final DateTime endsAt;
  final bool isActive;
  const Offer(this.id, this.startsAt, this.endsAt, this.isActive);

  bool activeAt(DateTime now) => isActive && !startsAt.isAfter(now) && now.isBefore(endsAt);

  static DateTime _date(Object? v) =>
      v is num ? DateTime.fromMillisecondsSinceEpoch(v.toInt(), isUtc: true) : DateTime.parse(v as String);

  factory Offer.fromMap(String id, Map<String, dynamic> m) {
    final starts = _date(m['startsAt']);
    final ends = _date(m['endsAt']);
    final active = m['isActive'] as bool;
    if (m['kind'] == 'bundle') {
      return BundleOffer(
        id,
        starts,
        ends,
        active,
        items: (m['items'] as List<dynamic>)
            .map((e) => e as Map<String, dynamic>)
            .map((i) => (modelId: i['modelId'] as String, quantity: (i['quantity'] as num).toInt()))
            .toList(),
        bundlePriceCents: (m['bundlePriceCents'] as num).toInt(),
        allowSurcharges: m['allowSurcharges'] as bool,
      );
    }
    return DiscountOffer(
      id,
      starts,
      ends,
      active,
      modelIds: (m['modelIds'] as List<dynamic>).cast<String>(),
      isPercent: m['discountType'] == 'percent',
      value: (m['value'] as num).toInt(),
    );
  }
}

class DiscountOffer extends Offer {
  final List<String> modelIds;
  final bool isPercent;
  final int value;
  const DiscountOffer(super.id, super.startsAt, super.endsAt, super.isActive,
      {required this.modelIds, required this.isPercent, required this.value});

  int perUnit(int unitCents) {
    final raw = isPercent ? (unitCents * value.clamp(0, maxPercentDiscount)) ~/ 100 : (value < 0 ? 0 : value);
    return raw > unitCents ? unitCents : raw;
  }
}

class BundleOffer extends Offer {
  final List<({String modelId, int quantity})> items;
  final int bundlePriceCents;
  final bool allowSurcharges;
  const BundleOffer(super.id, super.startsAt, super.endsAt, super.isActive,
      {required this.items, required this.bundlePriceCents, required this.allowSurcharges});
}

const int maxPercentDiscount = 90;

class PricedLine {
  final int unitPriceCents;
  final int subtotalCents;
  final int discountCents;
  final int lineTotalCents;
  final String? offerId;

  const PricedLine({
    required this.unitPriceCents,
    required this.subtotalCents,
    required this.discountCents,
    required this.lineTotalCents,
    this.offerId,
  });
}

PriceOption _active(List<PriceOption> list, String id) {
  for (final o in list) {
    if (o.id == id) {
      if (!o.isActive) break;
      return o;
    }
  }
  throw const PricingError('OPTION_UNAVAILABLE');
}

PricedModel _model(Map<String, PricedModel> models, String id) => models[id] ?? (throw const PricingError('NOT_FOUND'));

/// Returns (unit price, surcharges only).
(int, int) _unit(PricedModel m, Selection s) {
  final t = _active(m.thicknesses, s.thicknessId).cents;
  final b = _active(m.bodyColors, s.bodyColorId).cents;
  final a = _active(m.accessoryColors, s.accessoryColorId).cents;
  return (t + b + a, b + a);
}

/// Prices a single model line.
PricedLine priceModelLine({
  required Selection selection,
  required int quantity,
  required Map<String, PricedModel> models,
  required List<Offer> offers,
  required DateTime now,
}) {
  final model = _model(models, selection.modelId);
  final (unit, _) = _unit(model, selection);
  DiscountOffer? best;
  var bestPerUnit = 0;
  for (final o in offers) {
    if (o is! DiscountOffer || !o.activeAt(now) || !o.modelIds.contains(model.id)) continue;
    final d = o.perUnit(unit);
    if (d > bestPerUnit) {
      best = o;
      bestPerUnit = d;
    }
  }
  final subtotal = unit * quantity;
  final discount = bestPerUnit * quantity;
  return PricedLine(
    unitPriceCents: unit,
    subtotalCents: subtotal,
    discountCents: discount,
    lineTotalCents: subtotal - discount,
    offerId: best?.id,
  );
}

/// Prices a bundle line (one selection per bundle model).
PricedLine priceBundleLine({
  required String offerId,
  required List<Selection> selections,
  required int quantity,
  required Map<String, PricedModel> models,
  required List<Offer> offers,
  required DateTime now,
}) {
  final offer = offers.whereType<BundleOffer>().where((o) => o.id == offerId).firstOrNull;
  if (offer == null) throw const PricingError('NOT_FOUND');
  if (!offer.activeAt(now)) throw const PricingError('OFFER_EXPIRED');

  final selected = selections.map((s) => s.modelId).toList();
  final bundleIds = offer.items.map((i) => i.modelId).toList();
  final sameSet = selected.length == bundleIds.length &&
      selected.toSet().length == selected.length &&
      bundleIds.every(selected.contains);
  if (!sameSet) throw const PricingError('INVALID_INPUT');

  var regular = 0;
  var surcharges = 0;
  for (final item in offer.items) {
    final s = selections.firstWhere((x) => x.modelId == item.modelId);
    final (unit, extra) = _unit(_model(models, item.modelId), s);
    regular += unit * item.quantity;
    surcharges += extra * item.quantity;
  }
  final unit = offer.bundlePriceCents + (offer.allowSurcharges ? surcharges : 0);
  final subtotal = regular * quantity;
  final total = unit * quantity;
  return PricedLine(
    unitPriceCents: unit,
    subtotalCents: subtotal,
    discountCents: subtotal - total > 0 ? subtotal - total : 0,
    lineTotalCents: total,
    offerId: offer.id,
  );
}

/// Cart totals; the total is summed from line totals (a bundle above its parts has discount 0).
({int subtotalCents, int discountCents, int totalCents}) cartTotals(List<PricedLine> lines) => (
      subtotalCents: lines.fold(0, (s, l) => s + l.subtotalCents),
      discountCents: lines.fold(0, (s, l) => s + l.discountCents),
      totalCents: lines.fold(0, (s, l) => s + l.lineTotalCents),
    );
