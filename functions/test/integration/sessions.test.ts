/**
 * T089 — 30-day inactivity limit (FR-003) and "sign out everywhere" (FR-004).
 * Run with: npm run test:integration -w functions
 */
import { getAuth } from 'firebase-admin/auth';
import { Timestamp, type Firestore } from 'firebase-admin/firestore';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { signOutEverywhere } from '../../src/callables/customer/signOutEverywhere.js';
import { expireInactiveSessionsNow } from '../../src/scheduled/expireInactiveSessions.js';
import { call, initTestApp, resetEmulators, seedUser } from './helpers.js';

let db: Firestore;
const DAY = 24 * 60 * 60 * 1000;

beforeAll(() => {
  db = initTestApp();
});

async function authUser(uid: string) {
  await getAuth().createUser({ uid, email: `${uid}@example.test`, password: 'S0me-Long-Passw0rd!' });
}
const validAfter = async (uid: string) => Date.parse((await getAuth().getUser(uid)).tokensValidAfterTime!);

beforeEach(async () => {
  await resetEmulators();
  for (const uid of ['old', 'recent', 'mona']) {
    await seedUser(uid, 'customer');
    await authUser(uid);
  }
  await db.doc('sessions/old').set({ lastSeenAt: Timestamp.fromMillis(Date.now() - 31 * DAY) });
  await db.doc('sessions/recent').set({ lastSeenAt: Timestamp.fromMillis(Date.now() - 29 * DAY) });
});

describe('expireInactiveSessions', () => {
  it('revokes only sessions idle for more than 30 days', async () => {
    const before = { old: await validAfter('old'), recent: await validAfter('recent') };
    await new Promise((r) => setTimeout(r, 1100)); // tokensValidAfterTime has 1-second precision

    const res = await expireInactiveSessionsNow(new Date());

    expect(res).toEqual({ revoked: 1 });
    expect(await validAfter('old')).toBeGreaterThan(before.old);
    expect(await validAfter('recent')).toBe(before.recent);
    // The old session doc is removed, so the next login starts a fresh 30 days.
    expect((await db.doc('sessions/old').get()).exists).toBe(false);
    expect((await db.doc('sessions/recent').get()).exists).toBe(true);
  });

  it('keeps going when a user no longer exists in Auth', async () => {
    await getAuth().deleteUser('old');
    expect(await expireInactiveSessionsNow(new Date())).toEqual({ revoked: 0 });
    expect((await db.doc('sessions/old').get()).exists).toBe(false);
  });
});

describe('signOutEverywhere', () => {
  it('revokes the caller only and logs the event', async () => {
    const before = { mona: await validAfter('mona'), recent: await validAfter('recent') };
    await new Promise((r) => setTimeout(r, 1100));

    expect(await call(signOutEverywhere, {}, { uid: 'mona' })).toEqual({ ok: true, data: { ok: true } });

    expect(await validAfter('mona')).toBeGreaterThan(before.mona);
    expect(await validAfter('recent')).toBe(before.recent);
    const events = (await db.collection('securityEvents').where('type', '==', 'sign_out_everywhere').get()).docs.map((d) => d.data());
    expect(events).toEqual([expect.objectContaining({ actor: expect.objectContaining({ uid: 'mona' }) })]);
  });

  it('needs a signed-in caller', async () => {
    expect(await call(signOutEverywhere, {})).toMatchObject({ ok: false, reason: 'UNAUTHENTICATED' });
  });
});
