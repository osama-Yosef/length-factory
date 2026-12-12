/**
 * Shared setup for callable integration tests (Auth + Firestore emulators).
 * Callables are invoked through `fn.run(request)`, which runs the full secureCallable
 * wrapper (role check, rate limit, zod input, error mapping) but skips the HTTP layer.
 */
import { readFileSync } from 'node:fs';

import { getApps, initializeApp } from 'firebase-admin/app';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { HttpsError } from 'firebase-functions/https';
import { DEFAULT_DELIVERY_SETTINGS } from '@lf/shared';

export const PROJECT_ID = 'demo-length-factory';

export function initTestApp() {
  if (!process.env.FIRESTORE_EMULATOR_HOST || !process.env.FIREBASE_AUTH_EMULATOR_HOST) {
    throw new Error('Run with the Auth + Firestore emulators (npm run test:integration -w functions)');
  }
  if (!getApps().length) initializeApp({ projectId: PROJECT_ID });
  return getFirestore();
}

/** Wipes every document and every Auth account in the emulators. */
export async function resetEmulators(): Promise<void> {
  const fs = process.env.FIRESTORE_EMULATOR_HOST;
  const auth = process.env.FIREBASE_AUTH_EMULATOR_HOST;
  await fetch(`http://${fs}/emulator/v1/projects/${PROJECT_ID}/databases/(default)/documents`, { method: 'DELETE' });
  await fetch(`http://${auth}/emulator/v1/projects/${PROJECT_ID}/accounts`, { method: 'DELETE' });
}

interface Runnable {
  run(req: unknown): Promise<unknown>;
}

export interface CallOptions {
  uid?: string;
  ip?: string;
}

/** Calls a callable; returns `{ ok, data }` or `{ ok: false, reason, details }`. */
export async function call<T = Record<string, unknown>>(
  fn: unknown,
  data: unknown,
  opts: CallOptions = {},
): Promise<{ ok: true; data: T } | { ok: false; reason: string; details: Record<string, unknown> }> {
  const req = {
    data,
    auth: opts.uid ? { uid: opts.uid, token: { uid: opts.uid } } : undefined,
    rawRequest: { ip: opts.ip ?? '203.0.113.7', headers: { 'user-agent': 'vitest' } },
    acceptsStreaming: false,
  };
  try {
    return { ok: true, data: (await (fn as Runnable).run(req)) as T };
  } catch (err) {
    if (err instanceof HttpsError) {
      const details = (err.details ?? {}) as Record<string, unknown>;
      return { ok: false, reason: String(details.reason ?? err.code), details };
    }
    throw err;
  }
}

type CatalogEntry = { id: string } & Record<string, unknown>;
const catalogUrl = new URL('../../../emulator-seed/catalog.json', import.meta.url);
export const CATALOG = JSON.parse(readFileSync(catalogUrl, 'utf8')) as CatalogEntry[];

/** Catalog (tolo-saqet, modawara), delivery settings, stats and the order counter. */
export async function seedCatalog(): Promise<void> {
  const db = getFirestore();
  for (const { id, ...rest } of CATALOG) {
    await db.doc(`models/${id}`).set({ ...rest, nameLower: String(rest.name).toLowerCase() });
  }
  await db.doc('settings/delivery').set(DEFAULT_DELIVERY_SETTINGS);
  await db.doc('stats/production').set({ openOrders: 0, overCapacity: false });
  await db.doc('counters/orders').set({ next: 1001 });
}

export async function seedUser(
  uid: string,
  role: 'admin' | 'worker' | 'customer',
  extra: Record<string, unknown> = {},
): Promise<void> {
  const base = { name: `user ${uid}`, phone: '01012345678', email: `${uid}@example.test`, role, isActive: true };
  const customer = role === 'customer' ? { verified: false, balanceCents: 0, totalChargedCents: 0, totalPaidCents: 0 } : {};
  await getFirestore().doc(`users/${uid}`).set({ ...base, ...customer, ...extra, createdAt: FieldValue.serverTimestamp() });
}

export async function setCart(uid: string, lines: unknown[]): Promise<void> {
  await getFirestore().doc(`carts/${uid}`).set({ lines, updatedAt: FieldValue.serverTimestamp() });
}

/** tolo-saqet, 1.5 mm (520 EGP) + gold body (+15) + copper accessories (+20) = 555 EGP. */
export const GOLD_LINE = {
  lineId: 'l1',
  kind: 'model',
  modelId: 'tolo-saqet',
  thicknessId: 't15',
  bodyColorId: 'gold',
  accessoryColorId: 'copper',
  quantity: 2,
  note: 'بدون شعار',
} as const;
export const GOLD_LINE_TOTAL = 2 * (52000 + 1500 + 2000);
