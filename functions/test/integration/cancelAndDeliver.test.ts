/**
 * T109 — cancelOrder / markDelivered (FR-034, Acceptance 4.4–4.5).
 * Run with: npm run test:integration -w functions
 */
import { randomUUID } from 'node:crypto';

import type { Firestore } from 'firebase-admin/firestore';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { approveOrder } from '../../src/callables/admin/approveOrder.js';
import { cancelOrder } from '../../src/callables/admin/cancelOrder.js';
import { markDelivered } from '../../src/callables/admin/markDelivered.js';
import { placeOrder } from '../../src/callables/customer/placeOrder.js';
import { advanceProductionStep } from '../../src/callables/worker/advanceProductionStep.js';
import { call, GOLD_LINE, GOLD_LINE_TOTAL, initTestApp, resetEmulators, seedCatalog, seedUser, setCart } from './helpers.js';

let db: Firestore;
let orderId: string;

beforeAll(() => {
  db = initTestApp();
});

beforeEach(async () => {
  await resetEmulators();
  await seedCatalog();
  await seedUser('boss', 'admin', { name: 'المدير' });
  await seedUser('worker1', 'worker', { name: 'عامل' });
  await seedUser('nour', 'customer', { verified: false, name: 'نور' });
  await setCart('nour', [GOLD_LINE]);
  const res = await call<{ orderId: string; status: string }>(
    placeOrder,
    { idempotencyKey: randomUUID(), expectedTotalCents: GOLD_LINE_TOTAL },
    { uid: 'nour' },
  );
  if (!res.ok) throw new Error('setup: placeOrder failed');
  orderId = res.data.orderId;
});

const order = async () => (await db.doc(`orders/${orderId}`).get()).data()!;
const customer = async () => (await db.doc('users/nour').get()).data()!;
const ledger = async () => (await db.collection('ledger').orderBy('createdAt').get()).docs.map((d) => d.data());
const openOrders = async () => (await db.doc('stats/production').get()).data()?.openOrders;
const cancel = (reason = 'العميل لغى الطلب', uid = 'boss') => call(cancelOrder, { orderId, reason }, { uid });
const approve = () => call(approveOrder, { orderId }, { uid: 'boss' });
const step = (s: 'cut' | 'weld' | 'paint') => call(advanceProductionStep, { orderId, step: s }, { uid: 'worker1' });

describe('cancelOrder', () => {
  it('is admin-only and needs a reason', async () => {
    for (const uid of ['nour', 'worker1']) expect(await cancel('سبب كافي', uid)).toMatchObject({ ok: false, reason: 'FORBIDDEN' });
    expect(await cancel('اه')).toMatchObject({ ok: false, reason: 'INVALID_INPUT' });
    expect((await order()).status).toBe('awaiting_approval');
  });

  it('before the charge (awaiting approval): cancels with no ledger entry', async () => {
    expect(await cancel()).toMatchObject({ ok: true, data: { status: 'cancelled', reversedCents: 0 } });
    expect(await order()).toMatchObject({ status: 'cancelled', cancelReason: 'العميل لغى الطلب', cancelledBy: { uid: 'boss', name: 'المدير' } });
    expect(await ledger()).toEqual([]);
    expect(await openOrders()).toBe(0);
  });

  it('after the charge (in production): reverses the charge and frees the factory slot', async () => {
    await approve();
    expect((await customer()).balanceCents).toBe(GOLD_LINE_TOTAL);
    expect(await openOrders()).toBe(1);

    expect(await cancel()).toMatchObject({ ok: true, data: { status: 'cancelled', reversedCents: GOLD_LINE_TOTAL } });

    const entries = await ledger();
    expect(entries.map((e) => e.type)).toEqual(['order_charge', 'order_reversal']);
    expect(entries[1]).toMatchObject({ amountCents: -GOLD_LINE_TOTAL, orderId, balanceAfterCents: 0, reason: 'العميل لغى الطلب' });
    // A reversal undoes the charge: it is not a payment.
    expect(await customer()).toMatchObject({ balanceCents: 0, totalChargedCents: 0, totalPaidCents: 0 });
    expect((await db.doc(`productionOrders/${orderId}`).get()).exists).toBe(false);
    expect(await openOrders()).toBe(0);
    const ev = (await db.collection('securityEvents').where('type', '==', 'order_cancelled').get()).docs.map((d) => d.data());
    expect(ev).toEqual([expect.objectContaining({ targetUid: 'nour', details: expect.objectContaining({ orderId, reversedCents: GOLD_LINE_TOTAL }) })]);
  });

  it('a ready order: reverses the charge; the factory slot was already freed', async () => {
    await approve();
    for (const s of ['cut', 'weld', 'paint'] as const) await step(s);
    expect((await order()).status).toBe('ready');
    expect(await openOrders()).toBe(0);

    expect(await cancel()).toMatchObject({ ok: true, data: { reversedCents: GOLD_LINE_TOTAL } });
    expect((await customer()).balanceCents).toBe(0);
    expect(await openOrders()).toBe(0);
  });

  it('cannot cancel twice, or a delivered order', async () => {
    await cancel();
    expect(await cancel()).toMatchObject({ ok: false, reason: 'INVALID_TRANSITION' });
    expect(await ledger()).toEqual([]);
  });

  it('rejects unknown orders', async () => {
    expect(await call(cancelOrder, { orderId: 'nope', reason: 'سبب كافي' }, { uid: 'boss' })).toMatchObject({ ok: false, reason: 'NOT_FOUND' });
  });
});

describe('markDelivered', () => {
  const deliver = (uid = 'boss') => call(markDelivered, { orderId }, { uid });

  it('needs a ready order', async () => {
    expect(await deliver()).toMatchObject({ ok: false, reason: 'INVALID_TRANSITION' });
    await approve();
    expect(await deliver()).toMatchObject({ ok: false, reason: 'INVALID_TRANSITION' });
  });

  it('is admin-only, moves ready → delivered, and keeps the charge', async () => {
    await approve();
    for (const s of ['cut', 'weld', 'paint'] as const) await step(s);
    expect(await deliver('worker1')).toMatchObject({ ok: false, reason: 'FORBIDDEN' });

    expect(await deliver()).toMatchObject({ ok: true, data: { status: 'delivered' } });
    expect(await order()).toMatchObject({ status: 'delivered', deliveredBy: { uid: 'boss', name: 'المدير' } });
    expect((await order()).deliveredAt).toBeDefined();
    expect((await customer()).balanceCents).toBe(GOLD_LINE_TOTAL);
    // delivered orders can no longer be cancelled
    expect(await cancel()).toMatchObject({ ok: false, reason: 'INVALID_TRANSITION' });
  });
});
