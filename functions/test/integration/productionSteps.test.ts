/**
 * T078 — advanceProductionStep / undoProductionStep / setWorkerNote (FR-036..FR-039).
 * Run with: npm run test:integration -w functions
 */
import { randomUUID } from 'node:crypto';

import { Timestamp, type Firestore } from 'firebase-admin/firestore';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { placeOrder } from '../../src/callables/customer/placeOrder.js';
import { advanceProductionStep } from '../../src/callables/worker/advanceProductionStep.js';
import { setWorkerNote } from '../../src/callables/worker/setWorkerNote.js';
import { undoProductionStep } from '../../src/callables/worker/undoProductionStep.js';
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
  await seedUser('worker1', 'worker', { name: 'حسن' });
  await seedUser('worker2', 'worker', { name: 'محمود' });
  await seedUser('mona', 'customer', { verified: true, name: 'منى' });
  await setCart('mona', [GOLD_LINE]);
  const res = await call<{ orderId: string; status: string }>(
    placeOrder,
    { idempotencyKey: randomUUID(), expectedTotalCents: GOLD_LINE_TOTAL },
    { uid: 'mona' },
  );
  if (!res.ok || res.data.status !== 'in_production') throw new Error('setup: expected an order in production');
  orderId = res.data.orderId;
});

const step = (s: 'cut' | 'weld' | 'paint', uid = 'worker1') => call(advanceProductionStep, { orderId, step: s }, { uid });
const undo = (uid = 'worker1') => call(undoProductionStep, { orderId }, { uid });
const order = async () => (await db.doc(`orders/${orderId}`).get()).data()!;
const prod = async () => (await db.doc(`productionOrders/${orderId}`).get()).data();
const openOrders = async () => Number((await db.doc('stats/production').get()).data()?.openOrders ?? 0);

/** Moves the recorded `lastStep.at` into the past (the undo window is 5 minutes). */
async function ageLastStep(minutes: number) {
  const at = Timestamp.fromMillis(Date.now() - minutes * 60_000);
  await db.doc(`orders/${orderId}`).update({ 'lastStep.at': at });
  if ((await db.doc(`productionOrders/${orderId}`).get()).exists) {
    await db.doc(`productionOrders/${orderId}`).update({ 'lastStep.at': at });
  }
}

describe('advanceProductionStep', () => {
  it('is for workers and admins only', async () => {
    expect(await step('cut', 'mona')).toMatchObject({ ok: false, reason: 'FORBIDDEN' });
    expect(await step('cut', 'boss')).toMatchObject({ ok: true });
  });

  it('enforces the order cut → weld → paint', async () => {
    expect(await step('weld')).toMatchObject({ ok: false, reason: 'STEP_OUT_OF_ORDER' });
    expect(await step('paint')).toMatchObject({ ok: false, reason: 'STEP_OUT_OF_ORDER' });
    await step('cut');
    expect(await step('paint')).toMatchObject({ ok: false, reason: 'STEP_OUT_OF_ORDER' });
  });

  it('records who did each step and when, on the order and the factory copy', async () => {
    expect(await step('cut')).toMatchObject({ ok: true, data: { stage: 'welding' } });
    const o = await order();
    expect(o.production.cutAt).toBeInstanceOf(Timestamp);
    expect(o.production.cutBy).toEqual({ uid: 'worker1', name: 'حسن' });
    const p = (await prod())!;
    expect(p.stage).toBe('welding');
    expect(p.production.cutBy).toEqual({ uid: 'worker1', name: 'حسن' });
    expect(p.lastStep).toMatchObject({ step: 'cut', by: { uid: 'worker1', name: 'حسن' } });
  });

  it('is idempotent: a second press keeps the first worker', async () => {
    await step('cut', 'worker1');
    expect(await step('cut', 'worker2')).toMatchObject({ ok: true, data: { stage: 'welding' } });
    expect((await order()).production.cutBy.uid).toBe('worker1');
  });

  it('paint makes the order ready, removes it from the queue and frees capacity', async () => {
    expect(await openOrders()).toBe(1);
    await step('cut');
    await step('weld');
    expect(await step('paint')).toMatchObject({ ok: true, data: { stage: 'ready' } });
    const o = await order();
    expect(o.status).toBe('ready');
    expect(o.readyAt).toBeInstanceOf(Timestamp);
    expect(await prod()).toBeUndefined();
    expect(await openOrders()).toBe(0);
    // Pressing paint again (another device) changes nothing.
    expect(await step('paint', 'worker2')).toMatchObject({ ok: true, data: { stage: 'ready' } });
    expect(await openOrders()).toBe(0);
  });
});

describe('undoProductionStep', () => {
  it('undoes the last step within 5 minutes', async () => {
    await step('cut');
    await step('weld');
    expect(await undo()).toMatchObject({ ok: true, data: { stage: 'welding' } });
    const o = await order();
    expect(o.production.weldedAt).toBeUndefined();
    expect(o.production.cutAt).toBeDefined();
    expect((await prod())!.stage).toBe('welding');
    // Only the last step can be undone: nothing left to undo now.
    expect(await undo()).toMatchObject({ ok: false, reason: 'INVALID_TRANSITION' });
  });

  it('refuses after 5 minutes', async () => {
    await step('cut');
    await ageLastStep(6);
    expect(await undo()).toMatchObject({ ok: false, reason: 'UNDO_WINDOW_EXPIRED' });
    expect((await order()).production.cutAt).toBeDefined();
  });

  it('only the worker who recorded it, or an admin', async () => {
    await step('cut', 'worker1');
    expect(await undo('worker2')).toMatchObject({ ok: false, reason: 'FORBIDDEN' });
    expect(await undo('mona')).toMatchObject({ ok: false, reason: 'FORBIDDEN' });
    expect(await undo('boss')).toMatchObject({ ok: true, data: { stage: 'cutting' } });
  });

  it('undoing paint puts the order back in production and in the queue', async () => {
    await step('cut');
    await step('weld');
    await step('paint');
    expect(await undo()).toMatchObject({ ok: true, data: { stage: 'painting' } });
    const o = await order();
    expect(o.status).toBe('in_production');
    expect(o.readyAt).toBeUndefined();
    expect(o.production.paintedAt).toBeUndefined();
    const p = (await prod())!;
    expect(p.stage).toBe('painting');
    expect(p.production.weldedBy.uid).toBe('worker1');
    expect(JSON.stringify(p)).not.toMatch(/Cents|customerId|phone/);
    expect(await openOrders()).toBe(1);
  });
});

describe('setWorkerNote', () => {
  it('saves the note on the factory copy and the order', async () => {
    expect(await call(setWorkerNote, { orderId, note: 'اللون الدهبي خلص، مستنيين شحنة' }, { uid: 'worker1' })).toMatchObject({ ok: true });
    expect((await prod())!.workerNote).toBe('اللون الدهبي خلص، مستنيين شحنة');
    expect((await order()).workerNote).toBe('اللون الدهبي خلص، مستنيين شحنة');
  });

  it('rejects notes over 500 characters and customers', async () => {
    expect(await call(setWorkerNote, { orderId, note: 'x'.repeat(501) }, { uid: 'worker1' })).toMatchObject({ ok: false, reason: 'INVALID_INPUT' });
    expect(await call(setWorkerNote, { orderId, note: 'hi' }, { uid: 'mona' })).toMatchObject({ ok: false, reason: 'FORBIDDEN' });
  });
});
