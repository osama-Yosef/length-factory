/**
 * T104 — The admin's control over customer accounts (US6, FR-023/FR-031/FR-049):
 * adjustments with a written reason, suspend/reactivate, verification, and sign-in
 * blocking for suspended accounts. Run with: npm run test:integration -w functions
 */
import { randomUUID } from 'node:crypto';

import { getAuth } from 'firebase-admin/auth';
import { Timestamp, type Firestore } from 'firebase-admin/firestore';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { adjustBalance } from '../../src/callables/admin/adjustBalance.js';
import { setCustomerActive } from '../../src/callables/admin/setCustomerActive.js';
import { setCustomerVerified } from '../../src/callables/admin/setCustomerVerified.js';
import { checkSignIn } from '../../src/triggers/beforeUserSignedIn.js';
import { authFailureFromLog, handleAuthFailureLog } from '../../src/triggers/onAuthFailure.js';
import { call, initTestApp, resetEmulators, seedUser } from './helpers.js';

let db: Firestore;
process.env.AUDIT_SALT ??= 'test-salt';

beforeAll(() => {
  db = initTestApp();
});

beforeEach(async () => {
  await resetEmulators();
  await seedUser('boss', 'admin', { name: 'المدير' });
  await seedUser('worker1', 'worker');
  await seedUser('mona', 'customer', { name: 'منى', balanceCents: 100000, totalChargedCents: 100000, totalPaidCents: 0 });
  await getAuth().createUser({ uid: 'mona', email: 'mona@example.test', password: 'S0me-Long-Passw0rd!' });
});

const user = async () => (await db.doc('users/mona').get()).data()!;
const ledger = async () => (await db.collection('ledger').orderBy('createdAt').get()).docs.map((d) => d.data());
const events = async (type: string) =>
  (await db.collection('securityEvents').where('type', '==', type).get()).docs.map((d) => d.data());

describe('adjustBalance', () => {
  const adjust = (data: Record<string, unknown>, uid = 'boss') =>
    call(adjustBalance, { customerId: 'mona', amountCents: -5000, reason: 'خصم كمية', idempotencyKey: randomUUID(), ...data }, { uid });

  it('is admin-only', async () => {
    for (const uid of ['mona', 'worker1']) expect(await adjust({}, uid)).toMatchObject({ ok: false, reason: 'FORBIDDEN' });
    expect(await ledger()).toEqual([]);
  });

  it('needs a reason of 3..300 characters and a non-zero whole amount', async () => {
    for (const bad of [{ reason: undefined }, { reason: 'اه' }, { reason: '   ' }, { reason: 'x'.repeat(301) }, { amountCents: 0 }, { amountCents: 1.5 }]) {
      expect(await adjust(bad)).toMatchObject({ ok: false, reason: 'INVALID_INPUT' });
    }
    expect(await ledger()).toEqual([]);
  });

  it('writes an adjustment entry with its reason, both directions, and keeps every prior entry', async () => {
    expect(await adjust({ amountCents: -5000, reason: 'خصم كمية' })).toMatchObject({ ok: true, data: { balanceAfterCents: 95000 } });
    expect(await adjust({ amountCents: 2000, reason: 'مصاريف شحن' })).toMatchObject({ ok: true, data: { balanceAfterCents: 97000 } });

    expect(await ledger()).toEqual([
      expect.objectContaining({ type: 'adjustment', amountCents: -5000, reason: 'خصم كمية', balanceAfterCents: 95000, actor: { uid: 'boss', name: 'المدير', role: 'admin' } }),
      expect.objectContaining({ type: 'adjustment', amountCents: 2000, reason: 'مصاريف شحن', balanceAfterCents: 97000 }),
    ]);
    expect((await user()).balanceCents).toBe(97000);
    const ev = await events('adjustment');
    expect(ev).toHaveLength(2);
    expect(ev[0]).toMatchObject({ targetUid: 'mona', actor: { uid: 'boss', role: 'admin' } });
  });

  it('is idempotent', async () => {
    const key = randomUUID();
    const first = await adjust({ idempotencyKey: key });
    expect(await adjust({ idempotencyKey: key })).toEqual(first);
    expect(await ledger()).toHaveLength(1);
  });

  it('rejects non-customers', async () => {
    expect(await adjust({ customerId: 'worker1' })).toMatchObject({ ok: false, reason: 'NOT_FOUND' });
  });
});

describe('setCustomerActive', () => {
  const setActive = (active: boolean, uid = 'boss', customerId = 'mona') => call(setCustomerActive, { customerId, active }, { uid });

  it('is admin-only and only for customers', async () => {
    expect(await setActive(false, 'worker1')).toMatchObject({ ok: false, reason: 'FORBIDDEN' });
    expect(await setActive(false, 'boss', 'worker1')).toMatchObject({ ok: false, reason: 'NOT_FOUND' });
    expect(await setActive(false, 'boss', 'boss')).toMatchObject({ ok: false, reason: 'NOT_FOUND' });
  });

  it('suspending disables the Auth user, revokes sessions and logs customer_suspended', async () => {
    await db.doc('sessions/mona').set({ lastSeenAt: Timestamp.now() });
    const before = Date.parse((await getAuth().getUser('mona')).tokensValidAfterTime!);
    await new Promise((r) => setTimeout(r, 1100));

    expect(await setActive(false)).toMatchObject({ ok: true, data: { active: false } });

    const authUser = await getAuth().getUser('mona');
    expect(authUser.disabled).toBe(true);
    expect(Date.parse(authUser.tokensValidAfterTime!)).toBeGreaterThan(before);
    expect((await user()).isActive).toBe(false);
    expect((await db.doc('sessions/mona').get()).exists).toBe(false);
    expect(await events('customer_suspended')).toEqual([expect.objectContaining({ targetUid: 'mona' })]);
    // the balance and history are untouched
    expect((await user()).balanceCents).toBe(100000);
  });

  it('reactivating enables the account again', async () => {
    await setActive(false);
    expect(await setActive(true)).toMatchObject({ ok: true, data: { active: true } });
    expect((await getAuth().getUser('mona')).disabled).toBe(false);
    expect((await user()).isActive).toBe(true);
    expect(await events('customer_reactivated')).toHaveLength(1);
  });

  it('still updates the profile when the customer has no Auth account', async () => {
    await getAuth().deleteUser('mona');
    expect(await setActive(false)).toMatchObject({ ok: true });
    expect((await user()).isActive).toBe(false);
  });
});

describe('setCustomerVerified', () => {
  it('toggles verification and logs it (admin only)', async () => {
    expect(await call(setCustomerVerified, { customerId: 'mona', verified: true }, { uid: 'worker1' })).toMatchObject({ ok: false, reason: 'FORBIDDEN' });
    expect(await call(setCustomerVerified, { customerId: 'mona', verified: true }, { uid: 'boss' })).toMatchObject({ ok: true, data: { verified: true } });
    expect((await user()).verified).toBe(true);
    await call(setCustomerVerified, { customerId: 'mona', verified: false }, { uid: 'boss' });
    expect((await user()).verified).toBe(false);
    expect((await events('customer_verified')).map((e) => e.details.verified).sort()).toEqual([false, true]);
  });
});

describe('beforeUserSignedIn', () => {
  it('blocks a suspended account', async () => {
    await db.doc('users/mona').update({ isActive: false });
    await expect(checkSignIn({ uid: 'mona', ip: '203.0.113.7', userAgent: 'test' })).rejects.toMatchObject({ code: 'permission-denied' });
    expect(await events('login_success')).toEqual([]);
  });

  it('lets an active account in and logs login_success with a hashed IP', async () => {
    await checkSignIn({ uid: 'mona', ip: '203.0.113.7', userAgent: 'test' });
    const ev = await events('login_success');
    expect(ev).toHaveLength(1);
    expect(ev[0]!).toMatchObject({ targetUid: 'mona' });
    expect(ev[0]!.ipHash).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(ev[0])).not.toContain('203.0.113.7');
  });

  it('lets a brand-new account in (no profile yet, registration is creating it)', async () => {
    await expect(checkSignIn({ uid: 'newbie', ip: '203.0.113.7' })).resolves.toBeUndefined();
  });
});

describe('onAuthFailure', () => {
  const failed = {
    jsonPayload: {
      methodName: 'google.cloud.identitytoolkit.v1.AuthenticationService.SignInWithPassword',
      status: { code: 3, message: 'INVALID_LOGIN_CREDENTIALS' },
      requestMetadata: { callerIp: '198.51.100.9', callerSuppliedUserAgent: 'Mozilla/5.0' },
      request: { email: 'mona@example.test' },
    },
  };

  it('reads failed sign-ins from the log entry and ignores everything else', () => {
    expect(authFailureFromLog(failed)).toMatchObject({ ip: '198.51.100.9', code: 'INVALID_LOGIN_CREDENTIALS' });
    expect(authFailureFromLog({ jsonPayload: { ...failed.jsonPayload, status: undefined } })).toBeNull();
    expect(authFailureFromLog({ jsonPayload: { ...failed.jsonPayload, methodName: 'GetAccountInfo' } })).toBeNull();
    expect(authFailureFromLog('not json')).toBeNull();
  });

  it('logs login_failure with a hashed IP and never the email or IP', async () => {
    await handleAuthFailureLog(failed);
    const ev = await events('login_failure');
    expect(ev).toHaveLength(1);
    expect(ev[0]!.ipHash).toMatch(/^[0-9a-f]{64}$/);
    expect(ev[0]!.details).toMatchObject({ code: 'INVALID_LOGIN_CREDENTIALS' });
    expect(JSON.stringify(ev[0])).not.toMatch(/198\.51\.100\.9|mona@example/);
  });
});
