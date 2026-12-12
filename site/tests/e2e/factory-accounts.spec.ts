/**
 * T129 — quickstart.md scenarios 8–13 against the emulators, through the same callables
 * and rules the factory screen and the admin app use (their UI is covered by the Flutter
 * widget tests). Scenario 14 (WhatsApp template) is test/features/orders/whatsapp_message_test.dart.
 */
import { randomUUID } from 'node:crypto';

import { expect, test } from '@playwright/test';
import { FieldValue } from 'firebase-admin/firestore';

import { callable, db, eventually, PROJECT, signInSeed } from './emulator';

test.describe.configure({ mode: 'serial' });

let orderId = '';
let customerUid = '';
let workerToken = '';

/** Every key path in a document, nested ones included. */
const keyPaths = (v: unknown, prefix = ''): string[] =>
  v && typeof v === 'object' && !(v as { toDate?: unknown }).toDate
    ? Object.entries(v as Record<string, unknown>).flatMap(([k, x]) => [
        `${prefix}${k}`,
        ...keyPaths(x, `${prefix}${k}.`),
      ])
    : [];

test.beforeAll(async () => {
  // A verified customer orders: the order goes straight to the factory.
  const customer = await signInSeed('customer', true);
  customerUid = customer.uid;
  workerToken = (await signInSeed('worker')).idToken;
  const m = (await db.doc('models/tolo-saqet').get()).data()!;
  await db.doc(`carts/${customer.uid}`).set({
    lines: [
      {
        lineId: randomUUID(),
        kind: 'model',
        modelId: 'tolo-saqet',
        thicknessId: m.thicknesses[1].id,
        bodyColorId: m.bodyColors[1].id,
        accessoryColorId: m.accessoryColors[0].id,
        quantity: 3,
      },
    ],
    updatedAt: FieldValue.serverTimestamp(),
  });
  // Ask for the server's total first (a wrong expected total returns the right one).
  const probe = (await fetch(`http://127.0.0.1:5001/${PROJECT}/europe-west1/placeOrder`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${customer.idToken}` },
    body: JSON.stringify({ data: { idempotencyKey: randomUUID(), expectedTotalCents: 1 } }),
  }).then((r) => r.json())) as { error: { details: { totalCents: number } } };
  const placed = await callable<{ orderId: string; status: string }>(
    'placeOrder',
    { idempotencyKey: randomUUID(), expectedTotalCents: probe.error.details.totalCents },
    customer.idToken,
  );
  expect(placed.status).toBe('in_production');
  orderId = placed.orderId;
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

test('9 · "weld" before "cut" is refused with STEP_OUT_OF_ORDER', async () => {
  await expect(
    callable('advanceProductionStep', { orderId, step: 'weld' }, workerToken),
  ).rejects.toThrow('STEP_OUT_OF_ORDER');
});

test('10 · "cut" then undo within 5 minutes puts the order back as it was', async () => {
  await callable('advanceProductionStep', { orderId, step: 'cut' }, workerToken);
  const after = (await db.doc(`productionOrders/${orderId}`).get()).data()!;
  expect(Object.keys(after.production ?? {}).some((k) => k.startsWith('cut'))).toBe(true);

  await callable('undoProductionStep', { orderId }, workerToken);
  const back = (await db.doc(`productionOrders/${orderId}`).get()).data()!;
  expect(Object.keys(back.production ?? {}).some((k) => k.startsWith('cut'))).toBe(false);
});

test('11 · cut, weld and paint: ready for delivery and out of the queue', async () => {
  for (const step of ['cut', 'weld', 'paint'] as const) {
    await callable('advanceProductionStep', { orderId, step }, workerToken);
  }
  expect((await db.doc(`orders/${orderId}`).get()).data()?.status).toBe('ready');
  expect((await db.doc(`productionOrders/${orderId}`).get()).exists).toBe(false);
});

test('12 · a 100 EGP payment updates the customer statement within 5 s', async () => {
  const before = (await db.doc(`users/${customerUid}`).get()).data()!.balanceCents as number;
  await callable(
    'recordPayment',
    { customerId: customerUid, amountCents: 10_000, idempotencyKey: randomUUID() },
    (await signInSeed('admin')).idToken,
  );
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
