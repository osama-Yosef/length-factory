/**
 * T058 — approveOrder / rejectOrder (FR-006, FR-006a, FR-029a).
 * Run with: npm run test:integration -w functions
 */
import { randomUUID } from 'node:crypto';

import type { Firestore } from 'firebase-admin/firestore';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { approveOrder } from '../../src/callables/admin/approveOrder.js';
import { rejectOrder } from '../../src/callables/admin/rejectOrder.js';
import { placeOrder } from '../../src/callables/customer/placeOrder.js';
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
  await seedUser('worker1', 'worker');
  await seedUser('nour', 'customer', { verified: false, name: 'نور' });
  await setCart('nour', [GOLD_LINE]);
  const res = await call<{ orderId: string; status: string }>(
    placeOrder,
    { idempotencyKey: randomUUID(), expectedTotalCents: GOLD_LINE_TOTAL },
    { uid: 'nour' },
  );
  if (!res.ok || res.data.status !== 'awaiting_approval') throw new Error('setup: expected an order awaiting approval');
  orderId = res.data.orderId;
});

const events = async (type: string) =>
  (await db.collection('securityEvents').where('type', '==', type).get()).docs.map((d) => d.data());

describe('approveOrder', () => {
  it('is admin-only', async () => {
    for (const uid of ['nour', 'worker1']) {
      expect(await call(approveOrder, { orderId }, { uid })).toMatchObject({ ok: false, reason: 'FORBIDDEN' });
    }
    expect((await db.doc(`orders/${orderId}`).get()).data()?.status).toBe('awaiting_approval');
  });

  it('starts production, charges the customer and verifies them', async () => {
    const res = await call(approveOrder, { orderId }, { uid: 'boss' });
    expect(res).toMatchObject({ ok: true, data: { status: 'in_production' } });

    const order = (await db.doc(`orders/${orderId}`).get()).data()!;
    expect(order.status).toBe('in_production');
    expect(order.approvedAt).toBeDefined();

    const ledger = (await db.collection('ledger').get()).docs.map((d) => d.data());
    expect(ledger).toEqual([
      expect.objectContaining({ customerId: 'nour', type: 'order_charge', amountCents: GOLD_LINE_TOTAL, orderId, actor: { uid: 'boss', name: 'المدير', role: 'admin' } }),
    ]);
    const customer = (await db.doc('users/nour').get()).data()!;
    expect(customer).toMatchObject({ verified: true, balanceCents: GOLD_LINE_TOTAL, totalChargedCents: GOLD_LINE_TOTAL });
    expect(customer.verifiedAt).toBeDefined();

    expect((await db.doc(`productionOrders/${orderId}`).get()).exists).toBe(true);
    expect((await db.doc('stats/production').get()).data()?.openOrders).toBe(1);
    expect(await events('order_approved')).toHaveLength(1);
    expect(await events('customer_verified')).toEqual([expect.objectContaining({ targetUid: 'nour' })]);
  });

  it('refuses orders that are not awaiting approval (INVALID_TRANSITION)', async () => {
    expect((await call(approveOrder, { orderId }, { uid: 'boss' })).ok).toBe(true);
    expect(await call(approveOrder, { orderId }, { uid: 'boss' })).toMatchObject({ ok: false, reason: 'INVALID_TRANSITION' });
    expect((await db.collection('ledger').get()).size).toBe(1);
  });

  it('returns NOT_FOUND for unknown orders', async () => {
    expect(await call(approveOrder, { orderId: 'nope' }, { uid: 'boss' })).toMatchObject({ ok: false, reason: 'NOT_FOUND' });
  });
});

describe('rejectOrder', () => {
  it('needs a reason of 3..300 characters', async () => {
    expect(await call(rejectOrder, { orderId, reason: 'لا' }, { uid: 'boss' })).toMatchObject({ ok: false, reason: 'INVALID_INPUT' });
    expect(await call(rejectOrder, { orderId, reason: 'x'.repeat(301) }, { uid: 'boss' })).toMatchObject({ ok: false, reason: 'INVALID_INPUT' });
  });

  it('is admin-only', async () => {
    expect(await call(rejectOrder, { orderId, reason: 'مش متاح' }, { uid: 'worker1' })).toMatchObject({ ok: false, reason: 'FORBIDDEN' });
  });

  it('rejects with the reason and touches no money (FR-006a)', async () => {
    const res = await call(rejectOrder, { orderId, reason: 'الرقم مش بيرد' }, { uid: 'boss' });
    expect(res).toMatchObject({ ok: true, data: { status: 'rejected' } });
    expect((await db.doc(`orders/${orderId}`).get()).data()).toMatchObject({ status: 'rejected', rejectionReason: 'الرقم مش بيرد' });
    expect((await db.collection('ledger').get()).size).toBe(0);
    expect((await db.collection('productionOrders').get()).size).toBe(0);
    expect((await db.doc('users/nour').get()).data()).toMatchObject({ verified: false, balanceCents: 0 });
    expect(await events('order_rejected')).toHaveLength(1);
  });

  it('cannot approve a rejected order', async () => {
    await call(rejectOrder, { orderId, reason: 'الرقم مش بيرد' }, { uid: 'boss' });
    expect(await call(approveOrder, { orderId }, { uid: 'boss' })).toMatchObject({ ok: false, reason: 'INVALID_TRANSITION' });
  });
});
