import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import {
  computeCartTotals,
  DomainError,
  priceCartLine,
  type BundleCartLine,
  type ModelCartLine,
  type Offer,
  type PricedModel,
} from '../src/index.js';

interface FixtureCase {
  name: string;
  line: (Omit<ModelCartLine, 'lineId'> | Omit<BundleCartLine, 'lineId'>) & { kind: string };
  offerIds: string[];
  expected?: {
    unitPriceCents: number;
    subtotalCents: number;
    discountCents: number;
    lineTotalCents: number;
    offerId: string | null;
  };
  expectedError?: string;
}

interface Fixture {
  now: string;
  models: Record<string, PricedModel>;
  offers: Record<string, Omit<Offer, 'startsAt' | 'endsAt'> & { startsAt: string; endsAt: string }>;
  cases: FixtureCase[];
}

const fixture = JSON.parse(
  readFileSync(fileURLToPath(new URL('./fixtures/pricing-cases.json', import.meta.url)), 'utf8'),
) as Fixture;

const now = Date.parse(fixture.now);
const offers: Record<string, Offer> = Object.fromEntries(
  Object.entries(fixture.offers).map(([id, o]) => [
    id,
    { ...o, startsAt: Date.parse(o.startsAt), endsAt: Date.parse(o.endsAt) } as Offer,
  ]),
);

describe('pricing fixtures (shared with Flutter)', () => {
  for (const c of fixture.cases) {
    it(c.name, () => {
      const line = { ...c.line, lineId: 'l1' } as ModelCartLine | BundleCartLine;
      const run = () =>
        priceCartLine({
          line,
          models: fixture.models,
          offers: line.kind === 'bundle' ? Object.values(offers) : c.offerIds.map((id) => offers[id]!),
          now,
        });

      if (c.expectedError) {
        expect(run).toThrowError(DomainError);
        try {
          run();
        } catch (e) {
          expect((e as DomainError).reason).toBe(c.expectedError);
        }
        return;
      }

      const priced = run();
      expect(priced.unitPriceCents).toBe(c.expected!.unitPriceCents);
      expect(priced.subtotalCents).toBe(c.expected!.subtotalCents);
      expect(priced.discountCents).toBe(c.expected!.discountCents);
      expect(priced.lineTotalCents).toBe(c.expected!.lineTotalCents);
      expect(priced.offer?.offerId ?? null).toBe(c.expected!.offerId);
      expect(Number.isInteger(priced.lineTotalCents)).toBe(true);
    });
  }
});

describe('unit price breakdown (FR-009a)', () => {
  it('exposes thickness price and each color surcharge separately', () => {
    const priced = priceCartLine({
      line: {
        lineId: 'l1',
        kind: 'model',
        modelId: 'm1',
        thicknessId: 't20',
        bodyColorId: 'b-gold',
        accessoryColorId: 'a-gold',
        quantity: 1,
      },
      models: fixture.models,
      offers: [],
      now,
    });
    expect(priced.breakdown).toEqual({
      thicknessCents: 15000,
      bodySurchargeCents: 1500,
      accessorySurchargeCents: 2000,
    });
  });
});

describe('computeCartTotals', () => {
  it('sums subtotal, discount and total over priced lines', () => {
    const lines = [
      priceCartLine({
        line: { lineId: 'a', kind: 'model', modelId: 'm1', thicknessId: 't10', bodyColorId: 'b-black', accessoryColorId: 'a-black', quantity: 2 },
        models: fixture.models,
        offers: [offers['off-amt-m1']!],
        now,
      }),
      priceCartLine({
        line: { lineId: 'b', kind: 'model', modelId: 'm2', thicknessId: 't10', bodyColorId: 'b-white', accessoryColorId: 'a-white', quantity: 1 },
        models: fixture.models,
        offers: [],
        now,
      }),
    ];
    expect(computeCartTotals(lines)).toEqual({
      subtotalCents: 28000,
      discountCents: 6000,
      totalCents: 22000,
    });
  });

  it('rejects a missing model with NOT_FOUND', () => {
    expect(() =>
      priceCartLine({
        line: { lineId: 'x', kind: 'model', modelId: 'nope', thicknessId: 't10', bodyColorId: 'b', accessoryColorId: 'a', quantity: 1 },
        models: fixture.models,
        offers: [],
        now,
      }),
    ).toThrowError(expect.objectContaining({ reason: 'NOT_FOUND' }));
  });
});
