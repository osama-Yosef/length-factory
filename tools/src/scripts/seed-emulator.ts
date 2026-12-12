/**
 * T021 — Seeds the LOCAL emulators with demo data (never production: refuses to run
 * unless both emulator hosts are set and the project id starts with "demo-").
 *
 *   npm run emulators            # terminal 1
 *   npm run seed                 # terminal 2
 *
 * Accounts are emulator-only fake credentials, listed in emulator-seed/README.md.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { DEFAULT_DELIVERY_SETTINGS, ModelDocSchema } from '@lf/shared';
import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { FieldValue, getFirestore, Timestamp } from 'firebase-admin/firestore';
import { publishPublicCatalog } from '../lib/public-catalog.js';

const PROJECT_ID = process.env.GCLOUD_PROJECT ?? 'demo-length-factory';

if (!process.env.FIRESTORE_EMULATOR_HOST || !process.env.FIREBASE_AUTH_EMULATOR_HOST) {
  throw new Error('Refusing to seed: FIRESTORE_EMULATOR_HOST and FIREBASE_AUTH_EMULATOR_HOST must be set.');
}
if (!PROJECT_ID.startsWith('demo-')) {
  throw new Error(`Refusing to seed non-demo project "${PROJECT_ID}".`);
}

initializeApp({ projectId: PROJECT_ID });
const db = getFirestore();
const auth = getAuth();

const seedDir = new URL('../../../emulator-seed/', import.meta.url);
const accounts = JSON.parse(readFileSync(fileURLToPath(new URL('accounts.json', seedDir)), 'utf8')) as Array<{
  uid: string;
  email: string;
  password: string;
  name: string;
  phone: string;
  role: 'admin' | 'worker' | 'customer';
  verified?: boolean;
}>;
const catalog = JSON.parse(readFileSync(fileURLToPath(new URL('catalog.json', seedDir)), 'utf8')) as Array<
  { id: string } & Record<string, unknown>
>;

async function seedAccounts(): Promise<void> {
  for (const a of accounts) {
    try {
      await auth.deleteUser(a.uid);
    } catch {
      /* not there yet */
    }
    await auth.createUser({ uid: a.uid, email: a.email, password: a.password, displayName: a.name });
    const base = { name: a.name, phone: a.phone, email: a.email, role: a.role, isActive: true, createdAt: FieldValue.serverTimestamp() };
    await db.doc(`users/${a.uid}`).set(
      a.role === 'customer'
        ? { ...base, verified: a.verified ?? false, balanceCents: 0, totalChargedCents: 0, totalPaidCents: 0, pendingOrders: 0 }
        : base,
    );
  }
}

async function seedCatalog(): Promise<void> {
  for (const { id, ...rest } of catalog) {
    const model = ModelDocSchema.parse(rest);
    await db.doc(`models/${id}`).set({
      ...model,
      nameLower: model.name.toLowerCase(),
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
  }
}

async function seedOffersAndConfig(): Promise<void> {
  const now = Date.now();
  const day = 24 * 60 * 60 * 1000;
  await db.doc('offers/winter-10').set({
    kind: 'discount',
    title: 'خصم الشتا 10%',
    modelIds: ['modawara'],
    discountType: 'percent',
    value: 10,
    startsAt: Timestamp.fromMillis(now - day),
    endsAt: Timestamp.fromMillis(now + 30 * day),
    isActive: true,
  });
  await db.doc('offers/workshop-bundle').set({
    kind: 'bundle',
    title: 'باكدج الورشة',
    items: [
      { modelId: 'tolo-saqet', quantity: 2 },
      { modelId: 'modawara', quantity: 1 },
    ],
    bundlePriceCents: 130000,
    allowSurcharges: true,
    startsAt: Timestamp.fromMillis(now - day),
    endsAt: Timestamp.fromMillis(now + 30 * day),
    isActive: true,
  });
  // Spark plan: the delivery settings and the open-orders count live in one public doc.
  await db.doc('publicConfig/delivery').set({ ...DEFAULT_DELIVERY_SETTINGS, openOrders: 0, updatedAt: FieldValue.serverTimestamp() });
  await db.doc('counters/orders').set({ next: 1001 });
}

await seedAccounts();
await seedCatalog();
await seedOffersAndConfig();
await publishPublicCatalog(db);
console.log(`Seeded ${accounts.length} accounts, ${catalog.length} models, 2 offers, delivery config and publicCatalog/current into ${PROJECT_ID}.`);
