/**
 * T057 — placeOrder (contracts/callable-functions.md → placeOrder, FR-012..FR-021, FR-006).
 * Run with: npm run test:integration -w functions
 */
import { randomUUID } from 'node:crypto';

import { Timestamp, type Firestore } from 'firebase-admin/firestore';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { placeOrder } from '../../src/callables/customer/placeOrder.js';
import { call, GOLD_LINE, GOLD_LINE_TOTAL, initTestApp, resetEmulators, seedCatalog, seedUser, setCart } from './helpers.js';

let db: Firestore;
const DAY = 24 * 60 * 60 * 1000;

interface PlaceOrderResult {
  orderId: string;
  orderNumber: string;
  status: string;
  totalCents: number;
  estimatedDays: number;
  estimatedReadyDate: string;
}

beforeAll(() => {
  db = initTestApp();
});

beforeEach(async () => {
  await resetEmulators();
  await seedCatalog();
  await seedUser('vera', 'customer', { verified: true, name: 'فيرا' });
  await seedUser('nour', 'customer', { verified: false, name: 'نور' });
  await seedUser('worker1', 'worker');
});

const order = (expectedTotalCents: number, key = randomUUID()) => ({ idempotencyKey: key, expectedTotalCents });
const docsOf = async (col: string) => (await db.collection(col).get()).docs;

describe('placeOrder: verified customer', () => {
  it('goes straight to production, charges the account and empties the cart', async () => {
    await setCart('vera', [GOLD_LINE]);
    const res = await call<PlaceOrderResult>(placeOrder, { ...order(GOLD_LINE_TOTAL), customerNote: 'تسليم الصبح' }, { uid: 'vera' });
    if (!res.ok) throw new Error(`placeOrder failed: ${res.reason}`);

    expect(res.data).toMatchObject({ orderNumber: 'LF-1001', status: 'in_production', totalCents: GOLD_LINE_TOTAL, estimatedDays: 3 });
    expect(res.data.estimatedReadyDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);

    const saved = (await db.doc(`orders/${res.data.orderId}`).get()).data()!;
    expect(saved).toMatchObject({
      orderNumber: 'LF-1001',
      customerId: 'vera',
      customerName: 'فيرا',
      customerPhone: '01012345678',
      status: 'in_production',
      subtotalCents: GOLD_LINE_TOTAL,
      discountCents: 0,
      totalCents: GOLD_LINE_TOTAL,
      customerNote: 'تسليم الصبح',
      estimatedDays: 3,
    });
    // FR-018: the line is a frozen snapshot of the options and their prices
    expect(saved.lines[0]).toMatchObject({
      lineId: 'l1',
      kind: 'model',
      modelId: 'tolo-saqet',
      modelName: 'طوله ساقط',
      thickness: { id: 't15', label: '1.5 مم', priceCents: 52000 },
      bodyColor: { id: 'gold', name: 'دهبي مميز', hex: '#C9A227', surchargeCents: 1500 },
      accessoryColor: { id: 'copper', name: 'نحاسي مميز', hex: '#B87333', surchargeCents: 2000 },
      quantity: 2,
      unitPriceCents: 55500,
      discountCents: 0,
      lineTotalCents: GOLD_LINE_TOTAL,
      imagePublicId: 'local/tolo-saqet/base',
      note: 'بدون شعار',
    });

    const ledger = await docsOf('ledger');
    expect(ledger.map((d) => d.data())).toEqual([
      expect.objectContaining({ customerId: 'vera', type: 'order_charge', amountCents: GOLD_LINE_TOTAL, orderId: res.data.orderId, balanceAfterCents: GOLD_LINE_TOTAL }),
    ]);
    expect((await db.doc('users/vera').get()).data()).toMatchObject({ balanceCents: GOLD_LINE_TOTAL, totalChargedCents: GOLD_LINE_TOTAL });

    const production = (await db.doc(`productionOrders/${res.data.orderId}`).get()).data()!;
    expect(production).toMatchObject({ orderNumber: 'LF-1001', customerName: 'فيرا', stage: 'cutting', customerNote: 'تسليم الصبح' });
    expect(production.lines).toEqual([
      { modelName: 'طوله ساقط', thicknessLabel: '1.5 مم', bodyColor: { name: 'دهبي مميز', hex: '#C9A227' }, accessoryColor: { name: 'نحاسي مميز', hex: '#B87333' }, quantity: 2, note: 'بدون شعار' },
    ]);
    expect(JSON.stringify(production)).not.toMatch(/Cents|price/i);

    expect((await db.doc('stats/production').get()).data()?.openOrders).toBe(1);
    expect((await db.doc('carts/vera').get()).data()?.lines).toEqual([]);
    expect((await db.doc('counters/orders').get()).data()?.next).toBe(1002);
  });

  it('applies the best active discount and prices bundles server-side', async () => {
    const now = Date.now();
    await db.doc('offers/winter-10').set({ kind: 'discount', title: 'خصم 10%', modelIds: ['modawara'], discountType: 'percent', value: 10, startsAt: now - DAY, endsAt: now + DAY, isActive: true });
    await db.doc('offers/bundle').set({ kind: 'bundle', title: 'باكدج الورشة', items: [{ modelId: 'tolo-saqet', quantity: 2 }, { modelId: 'modawara', quantity: 1 }], bundlePriceCents: 130000, allowSurcharges: true, startsAt: now - DAY, endsAt: now + DAY, isActive: true });
    await setCart('vera', [
      { lineId: 'd1', kind: 'model', modelId: 'modawara', thicknessId: 't10', bodyColorId: 'white', accessoryColorId: 'silver', quantity: 1 },
      {
        lineId: 'b1',
        kind: 'bundle',
        offerId: 'bundle',
        quantity: 1,
        selections: [
          { modelId: 'tolo-saqet', thicknessId: 't10', bodyColorId: 'black', accessoryColorId: 'silver' },
          { modelId: 'modawara', thicknessId: 't10', bodyColorId: 'white', accessoryColorId: 'chrome' },
        ],
      },
    ]);
    // 38000 − 10% = 34200; bundle 130000 + chrome surcharge 1000 = 131000
    const res = await call<PlaceOrderResult>(placeOrder, order(34200 + 131000), { uid: 'vera' });
    if (!res.ok) throw new Error(`placeOrder failed: ${res.reason}`);
    const saved = (await db.doc(`orders/${res.data.orderId}`).get()).data()!;
    expect(saved.totalCents).toBe(165200);
    // the bundle (131000) costs more than its parts (2×45000 + 39000 = 129000), so it adds no discount
    expect(saved).toMatchObject({ subtotalCents: 38000 + 129000, discountCents: 3800 });
    expect(saved.lines[0]).toMatchObject({ discountCents: 3800, offer: { offerId: 'winter-10', kind: 'discount' } });
    expect(saved.lines[1]).toMatchObject({ kind: 'bundle', unitPriceCents: 131000, offer: { offerId: 'bundle', kind: 'bundle' } });
    expect(saved.lines[1].bundleItems).toHaveLength(2);

    const production = (await db.doc(`productionOrders/${res.data.orderId}`).get()).data()!;
    expect(production.lines.map((l: { modelName: string; quantity: number }) => [l.modelName, l.quantity])).toEqual([
      ['مدوّرة كلاسيك', 1],
      ['طوله ساقط', 2],
      ['مدوّرة كلاسيك', 1],
    ]);
  });
});

describe('placeOrder: unverified customer (FR-006)', () => {
  it('waits for approval: no charge, no production, delivery counter untouched', async () => {
    await setCart('nour', [GOLD_LINE]);
    const res = await call<PlaceOrderResult>(placeOrder, order(GOLD_LINE_TOTAL), { uid: 'nour' });
    if (!res.ok) throw new Error(`placeOrder failed: ${res.reason}`);
    expect(res.data.status).toBe('awaiting_approval');

    expect((await db.doc(`orders/${res.data.orderId}`).get()).data()?.status).toBe('awaiting_approval');
    expect(await docsOf('ledger')).toHaveLength(0);
    expect(await docsOf('productionOrders')).toHaveLength(0);
    expect((await db.doc('users/nour').get()).data()?.balanceCents).toBe(0);
    expect((await db.doc('stats/production').get()).data()?.openOrders).toBe(0);
    expect((await db.doc('carts/nour').get()).data()?.lines).toEqual([]);
  });
});

describe('placeOrder: prices and options are decided by the server', () => {
  it('returns PRICE_CHANGED with the new totals and writes nothing', async () => {
    await setCart('vera', [GOLD_LINE]);
    const res = await call(placeOrder, order(GOLD_LINE_TOTAL - 1000), { uid: 'vera' });
    expect(res).toMatchObject({ ok: false, reason: 'PRICE_CHANGED', details: { totalCents: GOLD_LINE_TOTAL } });
    expect(await docsOf('orders')).toHaveLength(0);
    expect((await db.doc('carts/vera').get()).data()?.lines).toHaveLength(1);
  });

  it('uses the price at order time, not when the item was added', async () => {
    await setCart('vera', [GOLD_LINE]);
    const model = (await db.doc('models/tolo-saqet').get()).data()!;
    model.thicknesses[1].priceCents = 50000; // admin lowered 1.5 mm from 520 to 500 EGP
    await db.doc('models/tolo-saqet').set(model);

    const stale = await call(placeOrder, order(GOLD_LINE_TOTAL), { uid: 'vera' });
    expect(stale).toMatchObject({ ok: false, reason: 'PRICE_CHANGED', details: { totalCents: GOLD_LINE_TOTAL - 4000 } });
    const fresh = await call<PlaceOrderResult>(placeOrder, order(GOLD_LINE_TOTAL - 4000), { uid: 'vera' });
    expect(fresh).toMatchObject({ ok: true, data: { totalCents: GOLD_LINE_TOTAL - 4000 } });
  });

  it('never trusts prices smuggled into the cart', async () => {
    await setCart('vera', [{ ...GOLD_LINE, unitPriceCents: 1 }]);
    expect(await call(placeOrder, order(2), { uid: 'vera' })).toMatchObject({ ok: false, reason: 'INVALID_INPUT' });
    expect(await docsOf('orders')).toHaveLength(0);
  });

  it('rejects inactive options and hidden models with OPTION_UNAVAILABLE', async () => {
    await setCart('vera', [GOLD_LINE]);
    const model = (await db.doc('models/tolo-saqet').get()).data()!;
    model.bodyColors[3].isActive = false; // gold
    await db.doc('models/tolo-saqet').set(model);
    expect(await call(placeOrder, order(GOLD_LINE_TOTAL), { uid: 'vera' })).toMatchObject({ ok: false, reason: 'OPTION_UNAVAILABLE' });

    model.bodyColors[3].isActive = true;
    model.status = 'hidden';
    await db.doc('models/tolo-saqet').set(model);
    expect(await call(placeOrder, order(GOLD_LINE_TOTAL), { uid: 'vera' })).toMatchObject({ ok: false, reason: 'OPTION_UNAVAILABLE' });
  });

  it('rejects an empty cart', async () => {
    await setCart('vera', []);
    expect(await call(placeOrder, order(0), { uid: 'vera' })).toMatchObject({ ok: false, reason: 'INVALID_INPUT' });
  });
});

describe('placeOrder: safety', () => {
  it('is idempotent: the same key returns the same order and charges once (FR-017)', async () => {
    await setCart('vera', [GOLD_LINE]);
    const key = randomUUID();
    const first = await call<PlaceOrderResult>(placeOrder, order(GOLD_LINE_TOTAL, key), { uid: 'vera' });
    const second = await call<PlaceOrderResult>(placeOrder, order(GOLD_LINE_TOTAL, key), { uid: 'vera' });
    expect(first.ok && second.ok).toBe(true);
    expect(second).toEqual(first);
    expect(await docsOf('orders')).toHaveLength(1);
    expect(await docsOf('ledger')).toHaveLength(1);
    expect((await db.doc('users/vera').get()).data()?.balanceCents).toBe(GOLD_LINE_TOTAL);
  });

  it('only customers can order', async () => {
    expect(await call(placeOrder, order(1), {})).toMatchObject({ ok: false, reason: 'UNAUTHENTICATED' });
    expect(await call(placeOrder, order(1), { uid: 'worker1' })).toMatchObject({ ok: false, reason: 'FORBIDDEN' });
  });

  it('allows 10 attempts per customer per hour, the 11th is RATE_LIMITED', async () => {
    await setCart('vera', []);
    for (let i = 0; i < 10; i++) await call(placeOrder, order(0), { uid: 'vera' });
    expect(await call(placeOrder, order(0), { uid: 'vera' })).toMatchObject({ ok: false, reason: 'RATE_LIMITED' });
  });
});

// T116 — offers (US7, Acceptance 7.1–7.4). Dates are stored as Timestamps, as the app writes them.
describe('placeOrder: offers', () => {
  const ts = (ms: number) => Timestamp.fromMillis(ms);
  const BUNDLE = {
    kind: 'bundle',
    title: 'باكدج الورشة',
    items: [{ modelId: 'tolo-saqet', quantity: 2 }, { modelId: 'modawara', quantity: 1 }],
    bundlePriceCents: 130000,
    allowSurcharges: true,
    isActive: true,
  };
  const live = () => ({ startsAt: ts(Date.now() - DAY), endsAt: ts(Date.now() + DAY) });
  // tolo-saqet t10 gold (+1500) / copper (+2000) ×2 = +7000; modawara t10 white / chrome (+1000) ×1
  const PREMIUM = [
    { modelId: 'tolo-saqet', thicknessId: 't10', bodyColorId: 'gold', accessoryColorId: 'copper' },
    { modelId: 'modawara', thicknessId: 't10', bodyColorId: 'white', accessoryColorId: 'chrome' },
  ];
  const bundleLine = (selections: unknown[] = PREMIUM, quantity = 1) => ({ lineId: 'b1', kind: 'bundle', offerId: 'bundle', quantity, selections });
  const noOrders = async () => expect(await docsOf('orders')).toHaveLength(0);

  it('an expired bundle is refused with OFFER_EXPIRED and nothing is written', async () => {
    await db.doc('offers/bundle').set({ ...BUNDLE, startsAt: ts(Date.now() - 3 * DAY), endsAt: ts(Date.now() - DAY) });
    await setCart('vera', [bundleLine()]);
    expect(await call(placeOrder, order(138000), { uid: 'vera' })).toMatchObject({ ok: false, reason: 'OFFER_EXPIRED' });
    await noOrders();
    expect((await db.doc('carts/vera').get()).data()?.lines).toHaveLength(1); // the customer sees why
  });

  it('a bundle switched off by the admin, or not started yet, is OFFER_EXPIRED too', async () => {
    await setCart('vera', [bundleLine()]);
    await db.doc('offers/bundle').set({ ...BUNDLE, ...live(), isActive: false });
    expect(await call(placeOrder, order(138000), { uid: 'vera' })).toMatchObject({ ok: false, reason: 'OFFER_EXPIRED' });
    await db.doc('offers/bundle').set({ ...BUNDLE, startsAt: ts(Date.now() + DAY), endsAt: ts(Date.now() + 2 * DAY) });
    expect(await call(placeOrder, order(138000), { uid: 'vera' })).toMatchObject({ ok: false, reason: 'OFFER_EXPIRED' });
    await noOrders();
  });

  it('an expired discount falls back to the normal price (PRICE_CHANGED with the real total)', async () => {
    await db.doc('offers/old').set({ kind: 'discount', title: 'خصم خلص', modelIds: ['tolo-saqet'], discountType: 'percent', value: 20, isActive: true, startsAt: ts(Date.now() - 3 * DAY), endsAt: ts(Date.now() - 1000) });
    await setCart('vera', [GOLD_LINE]);
    const discounted = Math.round(GOLD_LINE_TOTAL * 0.8);
    expect(await call(placeOrder, order(discounted), { uid: 'vera' })).toMatchObject({ ok: false, reason: 'PRICE_CHANGED', details: { totalCents: GOLD_LINE_TOTAL } });
    const res = await call<PlaceOrderResult>(placeOrder, order(GOLD_LINE_TOTAL), { uid: 'vera' });
    expect(res).toMatchObject({ ok: true, data: { totalCents: GOLD_LINE_TOTAL } });
  });

  it('bundle selections are checked per model', async () => {
    await db.doc('offers/bundle').set({ ...BUNDLE, ...live() });
    const cases: Array<[unknown[], string]> = [
      [[PREMIUM[0]], 'INVALID_INPUT'], // a model missing
      [[PREMIUM[0], PREMIUM[0]], 'INVALID_INPUT'], // the same model twice
      [[...PREMIUM, { modelId: 'modawara', thicknessId: 't15', bodyColorId: 'black', accessoryColorId: 'silver' }], 'INVALID_INPUT'], // extra
      [[PREMIUM[0], { ...PREMIUM[1], bodyColorId: 'gold' }], 'OPTION_UNAVAILABLE'], // gold is not a modawara color
      [[{ ...PREMIUM[0], thicknessId: 't99' }, PREMIUM[1]], 'OPTION_UNAVAILABLE'],
    ];
    for (const [selections, reason] of cases) {
      await setCart('vera', [bundleLine(selections)]);
      expect(await call(placeOrder, order(138000), { uid: 'vera' }), JSON.stringify(selections)).toMatchObject({ ok: false, reason });
    }
    await noOrders();
  });

  it('premium colour surcharges are added on top of the bundle price when allowSurcharges', async () => {
    await db.doc('offers/bundle').set({ ...BUNDLE, ...live() });
    await setCart('vera', [bundleLine(PREMIUM, 2)]);
    const res = await call<PlaceOrderResult>(placeOrder, order(2 * (130000 + 8000)), { uid: 'vera' });
    if (!res.ok) throw new Error(`placeOrder failed: ${res.reason}`);
    const saved = (await db.doc(`orders/${res.data.orderId}`).get()).data()!;
    expect(saved.lines[0]).toMatchObject({ kind: 'bundle', quantity: 2, unitPriceCents: 138000, lineTotalCents: 276000 });
    // parts: 2×(45000+3500) + (38000+1000) = 136000 per bundle → the bundle costs more, no discount shown
    expect(saved).toMatchObject({ subtotalCents: 272000, discountCents: 0, totalCents: 276000 });
  });

  it('…and are included in the bundle price when allowSurcharges is off', async () => {
    await db.doc('offers/bundle').set({ ...BUNDLE, ...live(), allowSurcharges: false });
    await setCart('vera', [bundleLine()]);
    expect(await call(placeOrder, order(138000), { uid: 'vera' })).toMatchObject({ ok: false, reason: 'PRICE_CHANGED', details: { totalCents: 130000 } });
    const res = await call<PlaceOrderResult>(placeOrder, order(130000), { uid: 'vera' });
    if (!res.ok) throw new Error(`placeOrder failed: ${res.reason}`);
    const saved = (await db.doc(`orders/${res.data.orderId}`).get()).data()!;
    expect(saved).toMatchObject({ subtotalCents: 136000, discountCents: 6000, totalCents: 130000 });
    // the factory sees each model of the bundle with its colours, without prices
    const production = (await db.doc(`productionOrders/${res.data.orderId}`).get()).data()!;
    expect(production.lines).toEqual([
      expect.objectContaining({ modelName: 'طوله ساقط', thicknessLabel: '1 مم', bodyColor: expect.objectContaining({ name: 'دهبي مميز' }), quantity: 2 }),
      expect.objectContaining({ modelName: 'مدوّرة كلاسيك', quantity: 1 }),
    ]);
  });

  it('when two discounts cover the same model, the bigger one wins', async () => {
    await db.doc('offers/p10').set({ kind: 'discount', title: '10%', modelIds: ['tolo-saqet'], discountType: 'percent', value: 10, isActive: true, ...live() });
    await db.doc('offers/a60').set({ kind: 'discount', title: '60 جنيه', modelIds: ['tolo-saqet', 'modawara'], discountType: 'amount', value: 6000, isActive: true, ...live() });
    await setCart('vera', [GOLD_LINE]); // 55500/unit: 10% = 5550 < 6000
    const res = await call<PlaceOrderResult>(placeOrder, order(GOLD_LINE_TOTAL - 2 * 6000), { uid: 'vera' });
    if (!res.ok) throw new Error(`placeOrder failed: ${res.reason}`);
    expect((await db.doc(`orders/${res.data.orderId}`).get()).data()!.lines[0]).toMatchObject({ discountCents: 12000, offer: { offerId: 'a60' } });
  });
});
