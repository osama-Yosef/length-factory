import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:length_factory/features/catalog/domain/pricing.dart';

/// T053 — The Dart pricing must give exactly the same numbers as the TypeScript
/// pricing (packages/shared), using the very same fixture file.
void main() {
  final fixture =
      jsonDecode(File('packages/shared/test/fixtures/pricing-cases.json').readAsStringSync()) as Map<String, dynamic>;
  final now = DateTime.parse(fixture['now'] as String);
  final models = (fixture['models'] as Map<String, dynamic>)
      .map((id, m) => MapEntry(id, PricedModel.fromMap(m as Map<String, dynamic>)));
  final offers = (fixture['offers'] as Map<String, dynamic>)
      .map((id, o) => MapEntry(id, Offer.fromMap(id, o as Map<String, dynamic>)));

  group('pricing fixtures (shared with TypeScript)', () {
    for (final raw in fixture['cases'] as List<dynamic>) {
      final c = raw as Map<String, dynamic>;
      test(c['name'] as String, () {
        final line = c['line'] as Map<String, dynamic>;
        PricedLine run() {
          if (line['kind'] == 'bundle') {
            return priceBundleLine(
              offerId: line['offerId'] as String,
              selections: (line['selections'] as List<dynamic>)
                  .map((s) => Selection.fromMap(s as Map<String, dynamic>))
                  .toList(),
              quantity: (line['quantity'] as num).toInt(),
              models: models,
              offers: offers.values.toList(),
              now: now,
            );
          }
          return priceModelLine(
            selection: Selection.fromMap(line),
            quantity: (line['quantity'] as num).toInt(),
            models: models,
            offers: (c['offerIds'] as List<dynamic>).map((id) => offers[id as String]!).toList(),
            now: now,
          );
        }

        if (c['expectedError'] != null) {
          expect(run, throwsA(isA<PricingError>().having((e) => e.reason, 'reason', c['expectedError'])));
          return;
        }
        final e = c['expected'] as Map<String, dynamic>;
        final r = run();
        expect(r.unitPriceCents, e['unitPriceCents']);
        expect(r.subtotalCents, e['subtotalCents']);
        expect(r.discountCents, e['discountCents']);
        expect(r.lineTotalCents, e['lineTotalCents']);
        expect(r.offerId, e['offerId']);
      });
    }
  });

  test('cart totals sum line totals', () {
    const a = PricedLine(unitPriceCents: 10000, subtotalCents: 20000, discountCents: 2000, lineTotalCents: 18000);
    const b = PricedLine(unitPriceCents: 8000, subtotalCents: 8000, discountCents: 4000, lineTotalCents: 4000);
    final t = cartTotals([a, b]);
    expect(t.subtotalCents, 28000);
    expect(t.discountCents, 6000);
    expect(t.totalCents, 22000);
  });
}
