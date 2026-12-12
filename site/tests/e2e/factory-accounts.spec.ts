/**
 * T129 / T145 — quickstart.md scenarios 8–13 against the emulators, through the same
 * batches and rules the factory screen and the admin app use (Spark plan: no Cloud
 * Functions; their UI is covered by the Flutter widget tests). Scenario 14 (WhatsApp template) is test/features/orders/whatsapp_message_test.dart.
 */
import { randomUUID } from 'node:crypto';

import { expect, test } from '@playwright/test';
import {
  advanceStep,
  approveOrder,
  placeOrder,
  recordPayment,
  signInAs,
  undoStep,
  type Session,
} from './client-ops';
import { db, eventually, PROJECT, signInSeed } from './emulator';

test.describe.configure({ mode: 'serial' });

let orderId = '';
let customerUid = '';
let workerToken = '';
let worker: Session;
let admin: Session;

/** Every key path in a document, nested ones included. */
const keyPaths = (v: unknown, prefix = ''): string[] =>
  v && typeof v === 'object' && !(v as { toDate?: unknown }).toDate
    ? Object.entries(v as Record<string, unknown>).flatMap(([k, x]) => [
        `${prefix}${k}`,
        ...keyPaths(x, `${prefix}${k}.`),
      ])
    : [];

test.beforeAll(async () => {
  // A verified customer orders on the website, and the admin app approves it.
  const customer = await signInAs('customer', true);
  customerUid = customer.uid;
  worker = await signInAs('worker');
  admin = await signInAs('admin');
  workerToken = (await signInSeed('worker')).idToken;
  const m = (await db.doc('models/tolo-saqet').get()).data()!;
  orderId = await placeOrder(customer, [
    {
      lineId: randomUUID(),
      kind: 'model',
      modelId: 'tolo-saqet',
      thicknessId: m.thicknesses[1].id,
      bodyColorId: m.bodyColors[1].id,
      accessoryColorId: m.accessoryColors[0].id,
      quantity: 3,
    },
  ]);
  await customer.close();
  await approveOrder(admin, orderId);
  expect((await db.doc(`orders/${orderId}`).get()).data()?.status).toBe('in_production');
});

test.afterAll(async () => {
  await worker?.close();
  await admin?.close();
});

test('8 · the factory copy of an order has no price field, and a worker cannot read orders', async () => {
  const prod = await eventually(async () =>
    (await db.doc(`productionOrders/${orderId}`).get()).data(),
  );
  const money = keyPaths(prod).filter((k) =>
    /price|cents|total|balance|amount|discount|surcharge/i.test(k),
  );
  expect(money).toEqual([]);

  const read = await fetch(
    `http://127.0.0.1:8080/v1/projects/${PROJECT}/databases/(default)/documents/orders/${orderId}`,
    { headers: { authorization: `Bearer ${workerToken}` } },
  );
  expect(read.status).toBe(403);
});

test('9 · "weld" before "cut" is refused by the rules', async () => {
  await expect(advanceStep(worker, orderId, 'weld')).rejects.toThrow(/permission/i);
});

test('10 · "cut" then undo within 5 minutes puts the order back as it was', async () => {
  await advanceStep(worker, orderId, 'cut');
  const after = (await db.doc(`productionOrders/${orderId}`).get()).data()!;
  expect(Object.keys(after.production ?? {}).some((k) => k.startsWith('cut'))).toBe(true);

  // Undo: the last step only, by the same worker (the factory screen's batch).
  await undoStep(worker, orderId);
  const back = (await db.doc(`productionOrders/${orderId}`).get()).data()!;
  expect(Object.keys(back.production ?? {}).some((k) => k.startsWith('cut'))).toBe(false);
});

test('11 · cut, weld and paint: ready for delivery and off the factory screen', async () => {
  for (const step of ['cut', 'weld', 'paint'] as const) await advanceStep(worker, orderId, step);
  expect((await db.doc(`orders/${orderId}`).get()).data()?.status).toBe('ready');
  // Spark: the copy stays (stage 'done', so a paint can be undone) until delivery;
  // the factory screen hides 'done' orders.
  expect((await db.doc(`productionOrders/${orderId}`).get()).data()?.stage).toBe('done');
});

test('12 · a 100 EGP payment updates the customer statement within 5 s', async () => {
  const before = (await db.doc(`users/${customerUid}`).get()).data()!.balanceCents as number;
  await recordPayment(admin, customerUid, 10_000, randomUUID().replaceAll('-', '').slice(0, 20));
  await eventually(
    async () =>
      (await db.doc(`users/${customerUid}`).get()).data()!.balanceCents === before - 10_000,
    5_000,
  );
  const entries = await db.collection('ledger').where('customerId', '==', customerUid).get();
  expect(
    entries.docs.some((d) => d.data().type === 'payment' && d.data().amountCents === -10_000),
  ).toBe(true);
});

test('13 · a customer writing their own balance is refused (permission-denied)', async () => {
  const { idToken } = await signInSeed('customer', true);
  const r = await fetch(
    `http://127.0.0.1:8080/v1/projects/${PROJECT}/databases/(default)/documents/users/${customerUid}?updateMask.fieldPaths=balanceCents`,
    {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${idToken}` },
      body: JSON.stringify({ fields: { balanceCents: { integerValue: '0' } } }),
    },
  );
  expect(r.status).toBe(403);
});
