import 'package:equatable/equatable.dart';

import '../../../catalog/domain/entities/catalog_entities.dart';

/// T118 — Offers (data-model.md → offers/{offerId}). Prices are integer cents.
enum OfferKind {
  discount('خصم'),
  bundle('باكدج');

  final String label;
  const OfferKind(this.label);
}

enum DiscountType {
  percent('نسبة %'),
  amount('مبلغ لكل قطعة');

  final String label;
  const DiscountType(this.label);
}

/// Where an offer stands right now (shown in the list).
enum OfferPhase {
  off('موقوف'),
  scheduled('لسه مابدأش'),
  running('شغّال على الموقع'),
  ended('خلص');

  final String label;
  const OfferPhase(this.label);
}

class BundleItem extends Equatable {
  final String modelId;
  final int quantity;
  const BundleItem({required this.modelId, this.quantity = 1});

  BundleItem copyWith({String? modelId, int? quantity}) =>
      BundleItem(modelId: modelId ?? this.modelId, quantity: quantity ?? this.quantity);

  @override
  List<Object?> get props => [modelId, quantity];
}

class OfferEntity extends Equatable {
  final String id;
  final OfferKind kind;
  final String title;
  final ImageRef image; // ImageRef.empty = none
  final DateTime startsAt;
  final DateTime endsAt; // exclusive
  final bool isActive;

  // discount
  final List<String> modelIds;
  final DiscountType discountType;
  final int value; // percent 1..90, or cents per piece

  // bundle
  final List<BundleItem> items;
  final int bundlePriceCents;
  final bool allowSurcharges;

  /// Set by the server when it switched a broken offer off.
  final String? invalidReason;

  const OfferEntity({
    required this.id,
    required this.kind,
    this.title = '',
    this.image = ImageRef.empty,
    required this.startsAt,
    required this.endsAt,
    this.isActive = true,
    this.modelIds = const [],
    this.discountType = DiscountType.percent,
    this.value = 0,
    this.items = const [],
    this.bundlePriceCents = 0,
    this.allowSurcharges = true,
    this.invalidReason,
  });

  OfferPhase phaseAt(DateTime now) {
    if (!isActive) return OfferPhase.off;
    if (now.isBefore(startsAt)) return OfferPhase.scheduled;
    if (!now.isBefore(endsAt)) return OfferPhase.ended;
    return OfferPhase.running;
  }

  OfferEntity copyWith({
    OfferKind? kind,
    String? title,
    ImageRef? image,
    DateTime? startsAt,
    DateTime? endsAt,
    bool? isActive,
    List<String>? modelIds,
    DiscountType? discountType,
    int? value,
    List<BundleItem>? items,
    int? bundlePriceCents,
    bool? allowSurcharges,
  }) =>
      OfferEntity(
        id: id,
        kind: kind ?? this.kind,
        title: title ?? this.title,
        image: image ?? this.image,
        startsAt: startsAt ?? this.startsAt,
        endsAt: endsAt ?? this.endsAt,
        isActive: isActive ?? this.isActive,
        modelIds: modelIds ?? this.modelIds,
        discountType: discountType ?? this.discountType,
        value: value ?? this.value,
        items: items ?? this.items,
        bundlePriceCents: bundlePriceCents ?? this.bundlePriceCents,
        allowSurcharges: allowSurcharges ?? this.allowSurcharges,
        invalidReason: invalidReason,
      );

  @override
  List<Object?> get props => [
        id,
        kind,
        title,
        image,
        startsAt,
        endsAt,
        isActive,
        modelIds,
        discountType,
        value,
        items,
        bundlePriceCents,
        allowSurcharges,
        invalidReason,
      ];
}

/// Same rules as `OfferDocSchema` in packages/shared (the server re-checks them and
/// switches a broken offer off).
class OfferRules {
  OfferRules._();

  static const maxPercent = 90;
  static const minBundleItems = 2;
  static const maxBundleItems = 10;

  static List<String> errors(OfferEntity o) {
    final e = <String>[];
    final t = o.title.trim().length;
    if (t < 2 || t > 80) e.add('اكتب اسم للعرض (من 2 لـ 80 حرف)');
    if (!o.startsAt.isBefore(o.endsAt)) e.add('تاريخ النهاية لازم يكون بعد تاريخ البداية');
    switch (o.kind) {
      case OfferKind.discount:
        if (o.modelIds.isEmpty) e.add('اختار موديل واحد على الأقل للخصم');
        if (o.discountType == DiscountType.percent && (o.value < 1 || o.value > maxPercent)) {
          e.add('نسبة الخصم من 1 لـ $maxPercent%');
        }
        if (o.discountType == DiscountType.amount && o.value <= 0) e.add('اكتب مبلغ الخصم لكل قطعة');
      case OfferKind.bundle:
        if (o.items.length < minBundleItems || o.items.length > maxBundleItems) {
          e.add('الباكدج من $minBundleItems لـ $maxBundleItems موديلات');
        }
        if (o.items.any((i) => i.modelId.isEmpty)) e.add('اختار الموديل في كل بند');
        final ids = o.items.map((i) => i.modelId).where((id) => id.isNotEmpty).toList();
        if (ids.toSet().length != ids.length) e.add('نفس الموديل متكرر في الباكدج. زوّد الكمية بدل ما تكرره');
        if (o.items.any((i) => i.quantity < 1 || i.quantity > 99)) e.add('كمية كل بند من 1 لـ 99');
        if (o.bundlePriceCents <= 0) e.add('اكتب سعر الباكدج');
    }
    return e;
  }

  /// Cheapest the bundle's pieces cost separately (cheapest thickness, normal colours):
  /// helps the admin set a bundle price that is really a deal. null if a model is unknown.
  static int? cheapestPartsCents(OfferEntity o, Map<String, ModelEntity> models) {
    var sum = 0;
    for (final i in o.items) {
      final m = models[i.modelId];
      if (m == null) return null;
      final prices = m.thicknesses.where((t) => t.isActive).map((t) => t.priceCents);
      if (prices.isEmpty) return null;
      sum += prices.reduce((a, b) => a < b ? a : b) * i.quantity;
    }
    return sum;
  }
}
