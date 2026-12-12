/**
 * T119 — Pure helpers for showing offers on the site (unit-tested). Prices still come from
 * @lf/shared, the same code the server uses; these only decide what to show.
 */
import {
  bestDiscount,
  type BundleOffer,
  type CartLine,
  type DiscountOffer,
  type Offer,
  type PricedLine,
} from '@lf/shared';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export const isLive = (o: Offer, now: number) => o.isActive && o.startsAt <= now && now < o.endsAt;

/** Remaining time, e.g. "2 يوم 05:12:09", "05:12:09", or null once it ended. */
export function formatCountdown(ms: number): string | null {
  if (ms <= 0) return null;
  const s = Math.floor(ms / 1000);
  const days = Math.floor(s / 86400);
  const hh = String(Math.floor((s % 86400) / 3600)).padStart(2, '0');
  const mm = String(Math.floor((s % 3600) / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return days > 0 ? `${days} يوم ${hh}:${mm}:${ss}` : `${hh}:${mm}:${ss}`;
}

/** The next moment an offer starts or ends after `now` (to re-price exactly then), or null. */
export function nextOfferChange(offers: Offer[], now: number): number | null {
  let next: number | null = null;
  for (const o of offers) {
    if (!o.isActive) continue;
    for (const t of [o.startsAt, o.endsAt]) if (t > now && (next === null || t < next)) next = t;
  }
  return next;
}

/** "From" price of a model with and without the best live discount (for cards). */
export function fromPrice(
  model: { id: string; fromPriceCents: number },
  offers: Offer[],
  now: number,
): { regularCents: number; finalCents: number; offer: DiscountOffer | null } {
  const best = bestDiscount(model.id, model.fromPriceCents, offers, now);
  return {
    regularCents: model.fromPriceCents,
    finalCents: model.fromPriceCents - (best?.perUnitCents ?? 0),
    offer: best?.offer ?? null,
  };
}

/** Cheapest a bundle's pieces cost separately (cheapest thickness + colours), or null if a model is missing. */
export function bundlePartsFromCents(
  bundle: BundleOffer,
  models: Record<string, { fromPriceCents: number }>,
): number | null {
  let sum = 0;
  for (const i of bundle.items) {
    const m = models[i.modelId];
    if (!m) return null;
    sum += m.fromPriceCents * i.quantity;
  }
  return sum;
}

export interface ExpiredOfferNotice {
  offerId: string;
  title: string;
}

/**
 * Discounts that ended in the last week on models in the cart, where the line now pays the
 * normal price: the cart tells the customer why the price went up (Acceptance 7.4).
 * Expired bundles are reported per line by pricing (OFFER_EXPIRED).
 */
export function expiredDiscountNotices(
  lines: CartLine[],
  priced: Array<PricedLine | undefined>,
  offers: Offer[],
  now: number,
): ExpiredOfferNotice[] {
  const notices = new Map<string, ExpiredOfferNotice>();
  lines.forEach((line, i) => {
    if (line.kind !== 'model') return;
    if ((priced[i]?.discountCents ?? 0) > 0) return;
    for (const o of offers) {
      if (o.kind !== 'discount' || !o.isActive || !o.modelIds.includes(line.modelId)) continue;
      if (o.endsAt <= now && now - o.endsAt < 7 * DAY)
        notices.set(o.id, { offerId: o.id, title: o.title });
    }
  });
  return [...notices.values()];
}

export interface ModelDeal {
  finalCents: number;
  title: string;
}

/** Live discount per model ("from" price after the best offer), for model cards. */
export function modelDeals(
  models: Array<{ id: string; fromPriceCents: number }>,
  offers: Offer[],
  now: number,
): Record<string, ModelDeal> {
  const deals: Record<string, ModelDeal> = {};
  for (const m of models) {
    const p = fromPrice(m, offers, now);
    if (p.offer && p.finalCents < p.regularCents)
      deals[m.id] = { finalCents: p.finalCents, title: p.offer.title };
  }
  return deals;
}

export function offerHeadline(o: DiscountOffer): string {
  return o.discountType === 'percent'
    ? `خصم ${o.value}%`
    : `خصم ${(o.value / 100).toLocaleString('en')} ج.م للقطعة`;
}
