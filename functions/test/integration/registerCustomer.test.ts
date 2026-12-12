/**
 * T056 — registerCustomer (contracts/callable-functions.md → Customer).
 * Run with: npm run test:integration -w functions
 */
import { createHash } from 'node:crypto';

import { getAuth } from 'firebase-admin/auth';
import type { Firestore } from 'firebase-admin/firestore';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { registerCustomer } from '../../src/callables/customer/registerCustomer.js';
import { call, initTestApp, resetEmulators } from './helpers.js';

let db: Firestore;
const realFetch = globalThis.fetch;
/** Passwords the mocked HIBP range API reports as breached. */
let breached = new Set<string>();

const sha1 = (s: string) => createHash('sha1').update(s).digest('hex').toUpperCase();

beforeAll(() => {
  db = initTestApp();
});

beforeEach(async () => {
  await resetEmulators();
  breached = new Set();
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input instanceof Request ? input.url : input);
    if (!url.startsWith('https://api.pwnedpasswords.com/range/')) return realFetch(input, init);
    const prefix = url.slice(-5);
    const body = [...breached]
      .map(sha1)
      .filter((h) => h.startsWith(prefix))
      .map((h) => `${h.slice(5)}:42`)
      .concat('0000000000000000000000000000000000A:1')
      .join('\r\n');
    return new Response(body, { status: 200 });
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

let ipCounter = 0;
/** A fresh IP per test so the per-IP rate limit only bites where it is tested. */
const freshIp = () => `198.51.100.${++ipCounter}`;

const input = (over: Record<string, unknown> = {}) => ({
  name: 'محمد علي',
  phone: '01012345678',
  email: `buyer${Math.random().toString(36).slice(2, 8)}@example.test`,
  password: 'Steam-Iron-2026!',
  ...over,
});

describe('registerCustomer', () => {
  it('creates the Auth account and a customer profile with safe defaults', async () => {
    const data = input({ email: 'New.Buyer@Example.test' });
    const res = await call(registerCustomer, data, { ip: freshIp() });
    expect(res).toEqual({ ok: true, data: { ok: true } });

    const user = await getAuth().getUserByEmail('new.buyer@example.test');
    const profile = (await db.doc(`users/${user.uid}`).get()).data();
    expect(profile).toMatchObject({
      name: 'محمد علي',
      phone: '01012345678',
      email: 'new.buyer@example.test',
      role: 'customer',
      verified: false,
      isActive: true,
      balanceCents: 0,
      totalChargedCents: 0,
      totalPaidCents: 0,
    });
    // the password is never stored in Firestore
    expect(JSON.stringify(profile)).not.toContain('Steam-Iron');

    const events = await db.collection('securityEvents').where('type', '==', 'register').get();
    expect(events.size).toBe(1);
    expect(events.docs[0]!.data().targetUid).toBe(user.uid);
  });

  it('rejects weak passwords with WEAK_PASSWORD', async () => {
    for (const password of ['password', '12345678', 'aaaaaaaaaa', 'qwertyuiop']) {
      const res = await call(registerCustomer, input({ password }), { ip: freshIp() });
      expect(res, password).toMatchObject({ ok: false, reason: 'WEAK_PASSWORD' });
    }
  });

  it('rejects passwords found in breaches with BREACHED_PASSWORD (k-anonymity)', async () => {
    breached.add('Summer#Cairo2024');
    const res = await call(registerCustomer, input({ password: 'Summer#Cairo2024' }), { ip: freshIp() });
    expect(res).toMatchObject({ ok: false, reason: 'BREACHED_PASSWORD' });

    // only the 5-char prefix of the hash leaves the server
    const hibpCalls = vi.mocked(globalThis.fetch).mock.calls
      .map(([u]) => String(u))
      .filter((u) => u.includes('pwnedpasswords'));
    expect(hibpCalls).toEqual([`https://api.pwnedpasswords.com/range/${sha1('Summer#Cairo2024').slice(0, 5)}`]);
  });

  it('answers an already-used email with the generic EMAIL_IN_USE_OR_INVALID', async () => {
    const ip = freshIp();
    const data = input();
    expect((await call(registerCustomer, data, { ip })).ok).toBe(true);
    const again = await call(registerCustomer, { ...data, password: 'Another-Strong-99' }, { ip });
    expect(again).toMatchObject({ ok: false, reason: 'EMAIL_IN_USE_OR_INVALID' });
  });

  it('rejects malformed input with INVALID_INPUT', async () => {
    const res = await call(registerCustomer, input({ phone: '12345', role: 'admin' }), { ip: freshIp() });
    expect(res).toMatchObject({ ok: false, reason: 'INVALID_INPUT' });
  });

  it('allows 5 sign-ups per IP per hour, the 6th is RATE_LIMITED', async () => {
    const ip = freshIp();
    for (let i = 0; i < 5; i++) {
      expect((await call(registerCustomer, input(), { ip })).ok, `call ${i + 1}`).toBe(true);
    }
    expect(await call(registerCustomer, input(), { ip })).toMatchObject({ ok: false, reason: 'RATE_LIMITED' });
  });
});
