import type { BundleOffer, CartLine, DiscountOffer, PricedLine } from '@lf/shared';
import { describe, expect, it } from 'vitest';

import {
  bundlePartsFromCents,
  expiredDiscountNotices,
  formatCountdown,
  fromPrice,
  nextOfferChange,
} from './offers-logic';

const NOW = Date.parse('2026-12-12T10:00:00Z');
const H = 3_600_000;
const disc = (over: Partial<DiscountOffer> = {}): DiscountOffer => ({
  id: 'd1',
  kind: 'discount',
  title: 'خصم الشتا',
  modelIds: ['a'],
  discountType: 'percent',
  value: 10,
  startsAt: NOW - 24 * H,
  endsAt: NOW + 24 * H,
  isActive: true,
  ...over,
});

describe('formatCountdown', () => {
  it('days + clock, clock only under a day, null when over', () => {
    expect(formatCountdown(2 * 24 * H + 5 * H + 12 * 60_000 + 9_000)).toBe('2 يوم 05:12:09');
    expect(formatCountdown(59_000)).toBe('00:00:59');
    expect(formatCountdown(0)).toBeNull();
  });
});

describe('nextOfferChange', () => {
  it('earliest future start or end of an active offer', () => {
    const offers = [
      disc({ endsAt: NOW + 5 * H }),
      disc({ id: 'd2', startsAt: NOW + 2 * H, endsAt: NOW + 9 * H }),
      disc({ id: 'off', isActive: false, endsAt: NOW + H }),
    ];
    expect(nextOfferChange(offers, NOW)).toBe(NOW + 2 * H);
    expect(nextOfferChange([disc({ endsAt: NOW - 1 })], NOW)).toBeNull();
  });
});

describe('fromPrice', () => {
  it('applies the best live discount to the "from" price', () => {
    const m = { id: 'a', fromPriceCents: 40000 };
    expect(
      fromPrice(m, [disc(), disc({ id: 'd2', discountType: 'amount', value: 5000 })], NOW),
    ).toMatchObject({ regularCents: 40000, finalCents: 35000, offer: { id: 'd2' } });
    expect(fromPrice(m, [disc({ startsAt: NOW + H })], NOW)).toMatchObject({
      finalCents: 40000,
      offer: null,
    });
  });
});

describe('bundlePartsFromCents', () => {
  it('sums cheapest prices × quantities', () => {
    const b = {
      items: [
        { modelId: 'a', quantity: 2 },
        { modelId: 'b', quantity: 1 },
      ],
    } as BundleOffer;
    expect(bundlePartsFromCents(b, { a: { fromPriceCents: 100 }, b: { fromPriceCents: 50 } })).toBe(
      250,
    );
    expect(bundlePartsFromCents(b, { a: { fromPriceCents: 100 } })).toBeNull();
  });
});

describe('expiredDiscountNotices', () => {
  const line: CartLine = {
    lineId: 'l1',
    kind: 'model',
    modelId: 'a',
    thicknessId: 't',
    bodyColorId: 'b',
    accessoryColorId: 'c',
    quantity: 1,
  };
  const full = { discountCents: 0 } as PricedLine;
  it('names discounts that ended this week on a cart model now at full price', () => {
    expect(expiredDiscountNotices([line], [full], [disc({ endsAt: NOW - H })], NOW)).toEqual([
      { offerId: 'd1', title: 'خصم الشتا' },
    ]);
  });
  it('stays quiet when the line still has a discount, the offer is old, live, switched off or on another model', () => {
    expect(
      expiredDiscountNotices(
        [line],
        [{ discountCents: 10 } as PricedLine],
        [disc({ endsAt: NOW - H })],
        NOW,
      ),
    ).toEqual([]);
    expect(
      expiredDiscountNotices([line], [full], [disc({ endsAt: NOW - 8 * 24 * H })], NOW),
    ).toEqual([]);
    expect(expiredDiscountNotices([line], [full], [disc()], NOW)).toEqual([]);
    expect(
      expiredDiscountNotices([line], [full], [disc({ endsAt: NOW - H, isActive: false })], NOW),
    ).toEqual([]);
    expect(
      expiredDiscountNotices([line], [full], [disc({ endsAt: NOW - H, modelIds: ['z'] })], NOW),
    ).toEqual([]);
  });
});
