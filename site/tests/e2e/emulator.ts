/**
 * Helpers that talk to the local emulators directly (Admin SDK + REST). They refuse to
 * run against anything but the `demo-` project, so a test can never touch real data.
 */
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';

import { getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore, Timestamp } from 'firebase-admin/firestore';

export const PROJECT = 'demo-length-factory';
process.env.FIRESTORE_EMULATOR_HOST ??= '127.0.0.1:8080';
process.env.FIREBASE_AUTH_EMULATOR_HOST ??= '127.0.0.1:9099';
if (!PROJECT.startsWith('demo-')) throw new Error('e2e runs on the demo emulator project only');

if (!getApps().length) initializeApp({ projectId: PROJECT });
export const db = getFirestore();
export { Timestamp };

interface SeedAccount {
  uid: string;
  email: string;
  password: string;
  role: string;
  verified?: boolean;
}
const accounts: SeedAccount[] = JSON.parse(
  readFileSync(resolve(__dirname, '../../../emulator-seed/accounts.json'), 'utf8'),
);

/** A seed account (its password is read from the seed file, never logged). */
export const seedAccount = (role: 'admin' | 'worker' | 'customer', verified?: boolean): SeedAccount =>
  accounts.find((x) => x.role === role && (verified === undefined || x.verified === verified))!;

/** A seed account's uid and ID token. */
export async function signInSeed(role: 'admin' | 'worker' | 'customer', verified?: boolean) {
  const a = seedAccount(role, verified);
  const r = await fetch(
    'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake',
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: a.email, password: a.password, returnSecureToken: true }),
    },
  ).then((x) => x.json() as Promise<{ idToken: string }>);
  return { uid: a.uid, idToken: r.idToken };
}

export const idTokenFor = async (role: 'admin' | 'worker') => (await signInSeed(role)).idToken;

/**
 * publicCatalog/current rebuilt from the collections, as the admin app's CatalogPublisher
 * does on every save (the website reads only this document).
 */
export async function publishCatalog(): Promise<void> {
  const plain = (id: string, d: Record<string, unknown>) =>
    Object.fromEntries([
      ['id', id],
      ...Object.entries(d)
        .filter(([k]) => !['createdAt', 'updatedAt', 'invalidReason'].includes(k))
        .map(([k, v]) => [k, v instanceof Timestamp ? v.toMillis() : v]),
    ]);
  const models = await db.collection('models').where('status', '==', 'published').get();
  const offers = await db.collection('offers').where('isActive', '==', true).get();
  await db.doc('publicCatalog/current').set({
    models: models.docs.map((d) => plain(d.id, d.data())),
    offers: offers.docs.map((d) => plain(d.id, d.data())).filter((o) => Number(o.endsAt) > Date.now()),
    updatedAt: Timestamp.now(),
  });
}

export const uniqueEmail = () => `e2e-${randomUUID().slice(0, 8)}@example.test`;
export const uniquePhone = () => `010${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;

/** Polls until `check` returns a truthy value (or fails after `ms`). */
export async function eventually<T>(
  check: () => Promise<T | null | undefined | false>,
  ms = 5_000,
): Promise<T> {
  const until = Date.now() + ms;
  for (;;) {
    const v = await check();
    if (v) return v;
    if (Date.now() > until) throw new Error(`not true within ${ms} ms`);
    await new Promise((r) => setTimeout(r, 250));
  }
}
