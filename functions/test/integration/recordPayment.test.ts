/**
 * T088 — recordPayment (FR-023): admin-only, positive amounts, exactly once per key.
 * Run with: npm run test:integration -w functions
 */
import { randomUUID } from 'node:crypto';

import type { Firestore } from 'firebase-admin/firestore';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { recordPayment } from '../../src/callables/admin/recordPayment.js';
import { call, initTestApp, resetEmulators, seedUser } from './helpers.js';

let db: Firestore;

beforeAll(() => {
  db = initTestApp();
});

beforeEach(async () => {
  await resetEmulators();
  await seedUser('boss', 'admin', { name: 'المدير' });
  await seedUser('worker1', 'worker');
  await seedUser('mona', 'customer', { verified: true, name: 'منى', balanceCents: 100000, totalChargedCents: 100000, totalPaidCents: 0 });
});

const pay = (data: Record<string, unknown>, uid = 'boss') =>
  call(recordPayment, { customerId: 'mona', amountCents: 30000, idempotencyKey: randomUUID(), ...data }, { uid });
const user = async () => (await db.doc('users/mona').get()).data()!;
const ledger = async () => (await db.collection('ledger').get()).docs.map((d) => d.data());

describe('recordPayment', () => {
  it('is admin-only', async () => {
    for (const uid of ['mona', 'worker1']) {
      expect(await pay({}, uid)).toMatchObject({ ok: false, reason: 'FORBIDDEN' });
    }
    expect(await ledger()).toEqual([]);
  });

  it('needs a positive whole amount', async () => {
    for (const amountCents of [0, -500, 10.5]) {
      expect(await pay({ amountCents })).toMatchObject({ ok: false, reason: 'INVALID_INPUT' });
    }
  });

  it('rejects unknown customers and non-customers', async () => {
    expect(await pay({ customerId: 'nobody' })).toMatchObject({ ok: false, reason: 'NOT_FOUND' });
    expect(await pay({ customerId: 'worker1' })).toMatchObject({ ok: false, reason: 'NOT_FOUND' });
  });

  it('posts a negative ledger entry and updates the totals', async () => {
    const res = await pay({ note: 'كاش في المصنع' });
    expect(res).toMatchObject({ ok: true, data: { balanceAfterCents: 70000 } });

    const u = await user();
    expect(u).toMatchObject({ balanceCents: 70000, totalChargedCents: 100000, totalPaidCents: 30000 });
    expect(await ledger()).toEqual([
      expect.objectContaining({
        customerId: 'mona',
        type: 'payment',
        amountCents: -30000,
        balanceAfterCents: 70000,
        note: 'كاش في المصنع',
        actor: { uid: 'boss', name: 'المدير', role: 'admin' },
      }),
    ]);
    const events = (await db.collection('securityEvents').where('type', '==', 'payment_recorded').get()).docs.map((d) => d.data());
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ targetUid: 'mona', details: { amountCents: 30000 } });
  });

  it('is idempotent: the same key records the payment once', async () => {
    const key = randomUUID();
    const first = await pay({ idempotencyKey: key });
    const second = await pay({ idempotencyKey: key });
    expect(second).toEqual(first);
    expect(await ledger()).toHaveLength(1);
    expect((await user()).balanceCents).toBe(70000);
  });

  it('allows paying more than the debt (credit balance)', async () => {
    expect(await pay({ amountCents: 150000 })).toMatchObject({ ok: true, data: { balanceAfterCents: -50000 } });
  });
});
