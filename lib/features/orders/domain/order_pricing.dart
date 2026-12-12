import 'package:cloud_firestore/cloud_firestore.dart' show Timestamp;

import '../../catalog/domain/pricing.dart';

/// T135 — Prices a website order at approval (Spark plan, research R18).
///
/// The customer's order holds choices only (`modelId`, `thicknessId`, colours,
/// quantity, or a bundle `offerId` + selections). This builds what `placeOrder` and
/// `approveOrder` used to build on the server, from the catalog documents:
///  - the frozen order lines with names, swatches and prices (spec FR-018);
///  - the price-free lines for the factory copy;
///  - the totals.
/// Pure: no Firestore calls, so it is unit-tested with plain maps.
class PricedOrder {
  final List<Map<String, dynamic>> lines;
  final List<Map<String, dynamic>> productionLines;
  final int subtotalCents;
  final int discountCents;
  final int totalCents;

  const PricedOrder({
    required this.lines,
    required this.productionLines,
    required this.subtotalCents,
    required this.discountCents,
    required this.totalCents,
  });
}

/// [models]: model documents by id (each map must include `id`).
/// [offers]: offer documents by id; `startsAt` / `endsAt` may be Timestamps.
PricedOrder priceOrder({
  required List<Map<String, dynamic>> choiceLines,
  required Map<String, Map<String, dynamic>> models,
  required Map<String, Map<String, dynamic>> offers,
  required DateTime now,
}) {
  final priced = {
    for (final e in models.entries) e.key: PricedModel.fromMap({...e.value, 'id': e.key})
  };
  final offerList = [for (final e in offers.entries) Offer.fromMap(e.key, _plainDates(e.value))];

  final lines = <Map<String, dynamic>>[];
  final production = <Map<String, dynamic>>[];
  final pricedLines = <PricedLine>[];

  for (final raw in choiceLines) {
    final quantity = (raw['quantity'] as num?)?.toInt() ?? 0;
    if (quantity < 1 || quantity > 999) throw const PricingError('INVALID_INPUT');
    final note = raw['note'] is String && (raw['note'] as String).isNotEmpty ? {'note': raw['note']} : const {};
    final lineId = raw['lineId'] as String? ?? '${lines.length + 1}';

    if (raw['kind'] == 'bundle') {
      final offerId = raw['offerId'] as String;
      final selections = (raw['selections'] as List<dynamic>? ?? [])
          .map((s) => Selection.fromMap(Map<String, dynamic>.from(s as Map)))
          .toList();
      final p = priceBundleLine(
        offerId: offerId,
        selections: selections,
        quantity: quantity,
        models: priced,
        offers: offerList,
        now: now,
      );
      pricedLines.add(p);
      final offer = offers[offerId]!;
      final items = <Map<String, dynamic>>[];
      for (final item in (offer['items'] as List<dynamic>)) {
        final modelId = (item as Map)['modelId'] as String;
        final itemQty = (item['quantity'] as num).toInt();
        final s = selections.firstWhere((x) => x.modelId == modelId);
        final o = _options(models[modelId]!, s);
        items.add({
          'modelId': modelId,
          'modelName': models[modelId]!['name'],
          'thickness': o.thickness,
          'bodyColor': o.body,
          'accessoryColor': o.accessory,
          'quantity': itemQty,
        });
        production.add({
          'modelName': models[modelId]!['name'],
          'thicknessLabel': o.thickness['label'],
          'bodyColor': _swatch(o.body),
          'accessoryColor': _swatch(o.accessory),
          'quantity': itemQty * quantity,
          ...note,
        });
      }
      lines.add({
        ..._money(lineId, 'bundle', quantity, p),
        'offer': {'offerId': offerId, 'title': offer['title'], 'kind': 'bundle'},
        'modelName': offer['title'] ?? '',
        'bundleItems': items,
        'imagePublicId': items.isEmpty ? '' : _baseImage(models[items.first['modelId']]!),
        'offerId': offerId,
        ...note,
      });
      continue;
    }

    final s = Selection.fromMap(raw);
    final model = models[s.modelId] ?? (throw const PricingError('NOT_FOUND'));
    final p = priceModelLine(selection: s, quantity: quantity, models: priced, offers: offerList, now: now);
    pricedLines.add(p);
    final o = _options(model, s);
    final combo = (model['comboImages'] as Map?)?['${s.bodyColorId}__${s.accessoryColorId}'];
    lines.add({
      ..._money(lineId, 'model', quantity, p),
      if (p.offerId != null)
        'offer': {'offerId': p.offerId, 'title': offers[p.offerId]?['title'] ?? '', 'kind': 'discount'},
      'modelId': s.modelId,
      'modelName': model['name'],
      'type': model['type'] ?? '',
      'thicknessId': s.thicknessId,
      'bodyColorId': s.bodyColorId,
      'accessoryColorId': s.accessoryColorId,
      'thickness': o.thickness,
      'bodyColor': o.body,
      'accessoryColor': o.accessory,
      'imagePublicId': combo is Map ? combo['publicId'] : _baseImage(model),
      ...note,
    });
    production.add({
      'modelName': model['name'],
      'thicknessLabel': o.thickness['label'],
      'bodyColor': _swatch(o.body),
      'accessoryColor': _swatch(o.accessory),
      'quantity': quantity,
      ...note,
    });
  }

  if (lines.isEmpty) throw const PricingError('INVALID_INPUT');
  final totals = cartTotals(pricedLines);
  return PricedOrder(
    lines: lines,
    productionLines: production,
    subtotalCents: totals.subtotalCents,
    discountCents: totals.discountCents,
    totalCents: totals.totalCents,
  );
}

Map<String, dynamic> _money(String lineId, String kind, int quantity, PricedLine p) => {
      'lineId': lineId,
      'kind': kind,
      'quantity': quantity,
      'unitPriceCents': p.unitPriceCents,
      'subtotalCents': p.subtotalCents,
      'discountCents': p.discountCents,
      'lineTotalCents': p.lineTotalCents,
    };

({Map<String, dynamic> thickness, Map<String, dynamic> body, Map<String, dynamic> accessory}) _options(
  Map<String, dynamic> model,
  Selection s,
) {
  Map<String, dynamic> find(String key, String id) => Map<String, dynamic>.from(
        (model[key] as List<dynamic>).cast<Map>().firstWhere((o) => o['id'] == id),
      );
  final t = find('thicknesses', s.thicknessId);
  final b = find('bodyColors', s.bodyColorId);
  final a = find('accessoryColors', s.accessoryColorId);
  Map<String, dynamic> color(Map<String, dynamic> c) =>
      {'id': c['id'], 'name': c['name'], 'hex': c['hex'], 'surchargeCents': c['surchargeCents']};
  return (
    thickness: {'id': t['id'], 'label': t['label'], 'priceCents': t['priceCents']},
    body: color(b),
    accessory: color(a),
  );
}

Map<String, dynamic> _swatch(Map<String, dynamic> c) => {'name': '${c['name'] ?? ''}', 'hex': '${c['hex'] ?? ''}'};

String _baseImage(Map<String, dynamic> model) => '${(model['baseImage'] as Map?)?['publicId'] ?? ''}';

Map<String, dynamic> _plainDates(Map<String, dynamic> offer) => {
      ...offer,
      for (final k in ['startsAt', 'endsAt'])
        if (offer[k] is Timestamp) k: (offer[k] as Timestamp).millisecondsSinceEpoch,
    };

// ───────────────────────── Delivery estimate (FR-015) ─────────────────────────
// Same rules as packages/shared/src/delivery.ts.

class DeliverySettings {
  final int baseDays;
  final int maxDays;
  final int ordersPerExtraDay;
  final List<int> weekendDays; // 0 = Sunday … 6 = Saturday

  const DeliverySettings({
    this.baseDays = 3,
    this.maxDays = 8,
    this.ordersPerExtraDay = 5,
    this.weekendDays = const [5],
  });

  factory DeliverySettings.fromMap(Map<String, dynamic>? m) => DeliverySettings(
        baseDays: (m?['baseDays'] as num?)?.toInt() ?? 3,
        maxDays: (m?['maxDays'] as num?)?.toInt() ?? 8,
        ordersPerExtraDay: (m?['ordersPerExtraDay'] as num?)?.toInt() ?? 5,
        weekendDays: (m?['weekendDays'] as List<dynamic>?)?.map((e) => (e as num).toInt()).toList() ?? const [5],
      );
}

int estimateDeliveryDays(int openOrders, DeliverySettings s) {
  final perDay = s.ordersPerExtraDay < 1 ? 1 : s.ordersPerExtraDay;
  final raw = s.baseDays + (openOrders < 0 ? 0 : openOrders) ~/ perDay;
  return raw < s.baseDays ? s.baseDays : (raw > s.maxDays ? s.maxDays : raw);
}

/// `YYYY-MM-DD`: the order day does not count, then [days] working days.
String estimateReadyDate(DateTime now, int days, DeliverySettings s) {
  var cursor = DateTime.utc(now.year, now.month, now.day);
  var added = 0;
  while (added < days) {
    cursor = cursor.add(const Duration(days: 1));
    if (!s.weekendDays.contains(cursor.weekday % 7)) added++;
  }
  return cursor.toIso8601String().substring(0, 10);
}
