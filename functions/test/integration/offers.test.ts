/**
 * T117 — onOfferWrite / expireOffers (US7, Acceptance 7.3).
 * Run with: npm run test:integration -w functions
 * When the functions emulator is running, the real trigger also reacts to these writes:
 * each test uses its own offer id and only looks at what concerns it.
 */
import { randomUUID } from 'node:crypto';

import { Timestamp, type Firestore } from 'firebase-admin/firestore';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { expireOffersNow } from '../../src/scheduled/expireOffers.js';
import { handleOfferWrite, offerProblem } from '../../src/triggers/onOfferWrite.js';
import { initTestApp, resetEmulators } from './helpers.js';

let db: Firestore;
const HOUR = 60 * 60 * 1000;
const NOW = Date.parse('2026-12-12T10:00:00Z');

beforeAll(() => {
  db = initTestApp();
});

beforeEach(async () => {
  await resetEmulators();
});

const ts = (ms: number) => Timestamp.fromMillis(ms);
const discount = (over: Record<string, unknown> = {}) => ({
  kind: 'discount',
  title: 'خصم الشتا',
  modelIds: ['tolo-saqet'],
  discountType: 'percent',
  value: 10,
  startsAt: ts(NOW - 24 * HOUR),
  endsAt: ts(NOW + 24 * HOUR),
  isActive: true,
  ...over,
});
const events = async (offerId: string) =>
  (await db.collection('securityEvents').where('type', '==', 'offer_change').get()).docs
    .map((d) => d.data())
    .filter((e) => e.details?.offerId === offerId && e.actor?.uid === 'boss');
let id = '';
beforeEach(() => {
  id = `o-${randomUUID()}`;
});

describe('offerProblem', () => {
  it('accepts valid offers (app shape, Timestamps) and names the first problem otherwise', () => {
    expect(offerProblem({ ...discount(), createdAt: ts(NOW), updatedAt: ts(NOW) })).toBeNull();
    expect(offerProblem(discount({ endsAt: ts(NOW - 48 * HOUR) }))).toMatch(/^endsAt/);
    expect(offerProblem(discount({ value: 95 }))).toMatch(/^value/);
    expect(offerProblem({ kind: 'bundle', title: 'باكدج', items: [{ modelId: 'a', quantity: 1 }], bundlePriceCents: 1000, allowSurcharges: true, startsAt: ts(NOW), endsAt: ts(NOW + HOUR), isActive: true })).toMatch(/^items/);
    expect(offerProblem({ kind: 'bundle', title: 'باكدج', items: [{ modelId: 'a', quantity: 1 }, { modelId: 'a', quantity: 2 }], bundlePriceCents: 1000, allowSurcharges: true, startsAt: ts(NOW), endsAt: ts(NOW + HOUR), isActive: true })).toMatch(/duplicate/);
  });
});

describe('handleOfferWrite', () => {
  it('logs the change and refreshes the offers tag', async () => {
    const revalidate = vi.fn(async () => true);
    await db.doc(`offers/${id}`).set(discount());
    await handleOfferWrite({ offerId: id, before: undefined, after: discount(), actorUid: 'boss', revalidate });
    expect(revalidate).toHaveBeenCalledWith(['offers']);
    expect(await events(id)).toEqual([
      expect.objectContaining({ actor: expect.objectContaining({ uid: 'boss' }), details: { offerId: id, action: 'created', kind: 'discount', title: 'خصم الشتا', isActive: true } }),
    ]);
  });

  it('switches a broken active offer off and keeps the reason, without refreshing yet', async () => {
    const revalidate = vi.fn(async () => true);
    const bad = discount({ value: 150 });
    await db.doc(`offers/${id}`).set(bad);
    expect(await handleOfferWrite({ offerId: id, before: undefined, after: bad, revalidate })).toMatchObject({ disabled: expect.stringMatching(/^value/) });
    expect((await db.doc(`offers/${id}`).get()).data()).toMatchObject({ isActive: false, invalidReason: expect.stringMatching(/^value/) });
    expect(revalidate).not.toHaveBeenCalled();
  });

  it('clears the reason once the admin fixes it; ignores timestamp-only writes', async () => {
    const revalidate = vi.fn(async () => true);
    await db.doc(`offers/${id}`).set({ ...discount({ isActive: false }), invalidReason: 'value: x' });
    await handleOfferWrite({ offerId: id, before: { ...discount({ value: 150, isActive: false }), invalidReason: 'value: x' }, after: { ...discount({ isActive: false }), invalidReason: 'value: x' }, revalidate });
    expect((await db.doc(`offers/${id}`).get()).data()?.invalidReason).toBeUndefined();

    revalidate.mockClear();
    await handleOfferWrite({ offerId: id, before: { ...discount(), updatedAt: ts(NOW) }, after: { ...discount(), updatedAt: ts(NOW + 1) }, revalidate });
    expect(revalidate).not.toHaveBeenCalled();
  });

  it('a deleted offer is logged and refreshed too', async () => {
    const revalidate = vi.fn(async () => true);
    await handleOfferWrite({ offerId: id, before: discount(), after: undefined, revalidate });
    expect(revalidate).toHaveBeenCalledWith(['offers']);
    await handleOfferWrite({ offerId: id, before: discount(), after: undefined, actorUid: 'boss', revalidate });
    expect((await events(id))[0]!.details).toMatchObject({ action: 'deleted', isActive: false });
  });
});

describe('expireOffersNow', () => {
  it('refreshes only when an active offer started or ended in the last hour', async () => {
    const revalidate = vi.fn(async () => true);
    await db.doc('offers/running').set(discount());
    await db.doc('offers/off').set(discount({ isActive: false, endsAt: ts(NOW - 10 * 60 * 1000) }));
    expect(await expireOffersNow(new Date(NOW), revalidate)).toEqual({ changed: [], revalidated: false });
    expect(revalidate).not.toHaveBeenCalled();

    await db.doc('offers/ended').set(discount({ endsAt: ts(NOW - 20 * 60 * 1000) }));
    await db.doc('offers/started').set(discount({ startsAt: ts(NOW - 50 * 60 * 1000) }));
    await db.doc('offers/old').set(discount({ endsAt: ts(NOW - 3 * HOUR) }));
    const res = await expireOffersNow(new Date(NOW), revalidate);
    expect(res.changed.sort()).toEqual(['ended', 'started']);
    expect(revalidate).toHaveBeenCalledWith(['offers']);
  });
});
