/**
 * T117 — Offers start and end by the clock, not by a write. Every hour, if any active
 * offer started or ended since the previous run, the website refreshes the `offers` tag
 * so it appears / disappears on its own (Acceptance 7.3). The site's offers cache is
 * also short (5 min), and the server re-checks the dates on every order anyway.
 */
import { logger } from 'firebase-functions';
import { onSchedule } from 'firebase-functions/scheduler';

import { REGION } from '../lib/callable.js';
import { db } from '../lib/db.js';
import { toMillis } from '../lib/orders.js';
import { REVALIDATE_SECRET, revalidateSite } from '../lib/revalidate.js';

export const RUN_EVERY_MS = 60 * 60 * 1000;

/** Active offers whose start or end falls in (from, to]. */
export async function offersTurningBetween(from: number, to: number): Promise<string[]> {
  const snap = await db().collection('offers').where('isActive', '==', true).get();
  return snap.docs
    .filter((d) => {
      const s = toMillis(d.data().startsAt);
      const e = toMillis(d.data().endsAt);
      return (s > from && s <= to) || (e > from && e <= to);
    })
    .map((d) => d.id);
}

export async function expireOffersNow(
  now: Date,
  revalidate: (tags: string[]) => Promise<boolean> = revalidateSite,
): Promise<{ changed: string[]; revalidated: boolean }> {
  // A little overlap with the previous run, so a late run never misses an offer.
  const changed = await offersTurningBetween(now.getTime() - RUN_EVERY_MS - 5 * 60 * 1000, now.getTime());
  if (!changed.length) return { changed, revalidated: false };
  const revalidated = await revalidate(['offers']);
  logger.info('offers_turned', { changed, revalidated });
  return { changed, revalidated };
}

export const expireOffers = onSchedule(
  { schedule: 'every 60 minutes', timeZone: 'Africa/Cairo', region: REGION, secrets: [REVALIDATE_SECRET] },
  async (event) => {
    await expireOffersNow(new Date(event.scheduleTime));
  },
);
