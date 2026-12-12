/**
 * firestore.rules — one test per row of contracts/firestore-access.md.
 * The batched writes of the Spark plan (orders, money, steps) are in spark.test.ts.
 * Run with: npm run test:rules -w functions   (starts the Firestore emulator)
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  type Firestore,
} from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';

const PROJECT_ID = 'demo-length-factory';
let env: RulesTestEnvironment;

const users = {
  admin: { name: 'مدير', phone: '01000000001', email: 'admin@test.local', role: 'admin', isActive: true },
  worker: { name: 'عامل', phone: '01000000002', email: 'worker@test.local', role: 'worker', isActive: true },
  alice: {
    name: 'أليس', phone: '01000000003', email: 'alice@test.local', role: 'customer', isActive: true,
    verified: true, balanceCents: 5000, totalChargedCents: 5000, totalPaidCents: 0,
  },
  bob: {
    name: 'بوب', phone: '01000000004', email: 'bob@test.local', role: 'customer', isActive: true,
    verified: false, balanceCents: 0, totalChargedCents: 0, totalPaidCents: 0,
  },
  suspended: {
    name: 'موقوف', phone: '01000000005', email: 'sus@test.local', role: 'customer', isActive: false,
    verified: true, balanceCents: 0, totalChargedCents: 0, totalPaidCents: 0,
  },
} as const;

const img = { publicId: 'length_factory/m1/base', width: 100, height: 100 };
const publishedModel = {
  name: 'طوله ساقط', nameLower: 'طوله ساقط', type: 'مكواة', description: '', slug: 'tolo', status: 'published',
  baseImage: img, bodyMask: img, accessoryMask: img, gallery: [],
  thicknesses: [{ id: 't10', label: '1 مم', valueMm: 1, priceCents: 10000, isActive: true }],
  bodyColors: [{ id: 'b1', name: 'أسود', hex: '#111111', surchargeCents: 0, isActive: true }],
  accessoryColors: [{ id: 'a1', name: 'فضي', hex: '#C0C0C0', surchargeCents: 0, isActive: true }],
  comboImages: {}, sortOrder: 0,
};

// Signed in a minute ago (customers are refused 30 days after sign-in).
const as = (uid: keyof typeof users | null): Firestore =>
  uid
    ? (env.authenticatedContext(uid, { auth_time: Math.floor(Date.now() / 1000) - 60 }).firestore() as unknown as Firestore)
    : (env.unauthenticatedContext().firestore() as unknown as Firestore);

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      rules: readFileSync(fileURLToPath(new URL('../../../firestore.rules', import.meta.url)), 'utf8'),
      host: '127.0.0.1',
      port: 8080,
    },
  });
});

afterAll(async () => {
  await env?.cleanup();
});

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    for (const [uid, data] of Object.entries(users)) await setDoc(doc(db, 'users', uid), data);
    await setDoc(doc(db, 'models', 'm1'), publishedModel);
    await setDoc(doc(db, 'models', 'm-draft'), { ...publishedModel, slug: 'draft', status: 'draft' });
    await setDoc(doc(db, 'offers', 'o1'), { kind: 'discount', title: 'خصم', isActive: true, modelIds: ['m1'], discountType: 'percent', value: 10, startsAt: Timestamp.fromMillis(0), endsAt: Timestamp.fromMillis(4102444800000) });
    await setDoc(doc(db, 'offers', 'o-off'), { kind: 'discount', title: 'موقوف', isActive: false, modelIds: ['m1'], discountType: 'percent', value: 10, startsAt: Timestamp.fromMillis(0), endsAt: Timestamp.fromMillis(4102444800000) });
    await setDoc(doc(db, 'carts', 'alice'), { lines: [] });
    await setDoc(doc(db, 'orders', 'o-alice'), { customerId: 'alice', totalCents: 1000, status: 'in_production' });
    await setDoc(doc(db, 'orders', 'o-bob'), { customerId: 'bob', totalCents: 2000, status: 'awaiting_approval' });
    await setDoc(doc(db, 'productionOrders', 'o-alice'), { orderNumber: 'LF-1', customerName: 'أليس', lines: [] });
    await setDoc(doc(db, 'ledger', 'l-alice'), { customerId: 'alice', type: 'order_charge', amountCents: 1000 });
    await setDoc(doc(db, 'ledger', 'l-bob'), { customerId: 'bob', type: 'payment', amountCents: -100 });
    await setDoc(doc(db, 'sessions', 'alice'), { lastSeenAt: new Date(0) });
    await setDoc(doc(db, 'settings', 'delivery'), { baseDays: 3 });
    await setDoc(doc(db, 'publicConfig', 'delivery'), { estimatedDays: 3 });
    await setDoc(doc(db, 'stats', 'production'), { openOrders: 1 });
    await setDoc(doc(db, 'securityEvents', 'e1'), { type: 'register' });
    await setDoc(doc(db, 'rateLimits', 'k'), { count: 1 });
    await setDoc(doc(db, 'idempotency', 'alice_k'), { result: {} });
    await setDoc(doc(db, 'products', 'p1'), { name: 'قديم', quantity: 10, price: 50 });
    await setDoc(doc(db, 'payments', 'pay1'), { customerId: 'alice', amount: 10 });
  });
});

describe('users/{uid}', () => {
  it('owner reads own profile; others (customer, worker, visitor) cannot', async () => {
    await assertSucceeds(getDoc(doc(as('alice'), 'users/alice')));
    await assertFails(getDoc(doc(as('bob'), 'users/alice')));
    await assertFails(getDoc(doc(as('worker'), 'users/alice')));
    await assertFails(getDoc(doc(as(null), 'users/alice')));
  });
  it('owner may update name and phone only', async () => {
    await assertSucceeds(updateDoc(doc(as('alice'), 'users/alice'), { name: 'أليس م', phone: '01111111111' }));
  });
  it('CHANGE 1: customer cannot write balanceCents (or any money field)', async () => {
    await assertFails(updateDoc(doc(as('alice'), 'users/alice'), { balanceCents: 0 }));
    await assertFails(updateDoc(doc(as('alice'), 'users/alice'), { balanceCents: 999999 }));
    await assertFails(updateDoc(doc(as('alice'), 'users/alice'), { totalPaidCents: 5000 }));
  });
  it('customer cannot change role, verified or isActive', async () => {
    await assertFails(updateDoc(doc(as('alice'), 'users/alice'), { role: 'admin' }));
    await assertFails(updateDoc(doc(as('bob'), 'users/bob'), { verified: true }));
    await assertFails(updateDoc(doc(as('suspended'), 'users/suspended'), { isActive: true }));
  });
  it('a client cannot create a profile that is not an exact new customer (see spark.test.ts)', async () => {
    await assertFails(setDoc(doc(as('newbie' as never), 'users/newbie'), { role: 'customer', balanceCents: 0 }));
  });
  it('admin reads any profile and edits name/phone, but never a balance without a ledger entry', async () => {
    await assertSucceeds(getDoc(doc(as('admin'), 'users/alice')));
    await assertSucceeds(updateDoc(doc(as('admin'), 'users/alice'), { name: 'أليس أحمد' }));
    await assertFails(updateDoc(doc(as('admin'), 'users/alice'), { balanceCents: 0 }));
  });
  it('admin manages staff role and isActive; a customer isActive change needs a security event', async () => {
    await assertSucceeds(updateDoc(doc(as('admin'), 'users/worker'), { isActive: false }));
    await assertFails(updateDoc(doc(as('admin'), 'users/alice'), { isActive: false }));
  });
});

describe('models/{id}', () => {
  it('anyone (even a visitor) reads published models', async () => {
    await assertSucceeds(getDoc(doc(as(null), 'models/m1')));
    await assertSucceeds(getDocs(query(collection(as(null), 'models'), where('status', '==', 'published'))));
  });
  it('drafts are visible to the admin only', async () => {
    await assertFails(getDoc(doc(as(null), 'models/m-draft')));
    await assertFails(getDoc(doc(as('alice'), 'models/m-draft')));
    await assertSucceeds(getDoc(doc(as('admin'), 'models/m-draft')));
  });
  it('only the admin writes models', async () => {
    await assertFails(updateDoc(doc(as('alice'), 'models/m1'), { name: 'x' }));
    await assertFails(updateDoc(doc(as('worker'), 'models/m1'), { name: 'x' }));
    await assertSucceeds(updateDoc(doc(as('admin'), 'models/m1'), { name: 'طوله ساقط 2' }));
  });
  it('admin cannot save a model without thicknesses', async () => {
    await assertFails(setDoc(doc(as('admin'), 'models/bad'), { ...publishedModel, thicknesses: [] }));
  });
});

describe('offers/{id}', () => {
  it('active offers are public; disabled ones are admin-only', async () => {
    await assertSucceeds(getDoc(doc(as(null), 'offers/o1')));
    await assertFails(getDoc(doc(as('alice'), 'offers/o-off')));
    await assertSucceeds(getDoc(doc(as('admin'), 'offers/o-off')));
  });
  it('only the admin writes offers', async () => {
    await assertFails(updateDoc(doc(as('alice'), 'offers/o1'), { value: 90 }));
    await assertSucceeds(updateDoc(doc(as('admin'), 'offers/o1'), { value: 20 }));
  });
});

describe('carts/{uid}', () => {
  const line = { lineId: 'l1', kind: 'model', modelId: 'm1', thicknessId: 't10', bodyColorId: 'b1', accessoryColorId: 'a1', quantity: 1 };
  it('owner reads and writes own cart with the allowed shape', async () => {
    await assertSucceeds(getDoc(doc(as('alice'), 'carts/alice')));
    await assertSucceeds(setDoc(doc(as('alice'), 'carts/alice'), { lines: [line], updatedAt: serverTimestamp() }));
  });
  it('rejects extra keys and more than 50 lines', async () => {
    await assertFails(setDoc(doc(as('alice'), 'carts/alice'), { lines: [], totalCents: 1, updatedAt: serverTimestamp() }));
    const many = Array.from({ length: 51 }, (_, i) => ({ ...line, lineId: `l${i}` }));
    await assertFails(setDoc(doc(as('alice'), 'carts/alice'), { lines: many, updatedAt: serverTimestamp() }));
  });
  it("cannot touch someone else's cart; worker has no access", async () => {
    await assertFails(getDoc(doc(as('bob'), 'carts/alice')));
    await assertFails(setDoc(doc(as('bob'), 'carts/alice'), { lines: [], updatedAt: serverTimestamp() }));
    await assertFails(getDoc(doc(as('worker'), 'carts/alice')));
  });
  it('CHANGE 6: suspended customers are denied', async () => {
    await assertFails(setDoc(doc(as('suspended'), 'carts/suspended'), { lines: [], updatedAt: serverTimestamp() }));
  });
  it('admin can read carts', async () => {
    await assertSucceeds(getDoc(doc(as('admin'), 'carts/alice')));
  });
});

describe('orders/{id}', () => {
  it('customer reads own orders only', async () => {
    await assertSucceeds(getDoc(doc(as('alice'), 'orders/o-alice')));
    await assertFails(getDoc(doc(as('alice'), 'orders/o-bob')));
    await assertSucceeds(getDocs(query(collection(as('alice'), 'orders'), where('customerId', '==', 'alice'))));
  });
  it('CHANGE 3: worker cannot read orders (prices) at all', async () => {
    await assertFails(getDoc(doc(as('worker'), 'orders/o-alice')));
  });
  it('CHANGE 4: no client writes a price or an arbitrary status (see spark.test.ts)', async () => {
    await assertFails(setDoc(doc(as('alice'), 'orders/new'), { customerId: 'alice', status: 'in_production', totalCents: 1 }));
    await assertFails(updateDoc(doc(as('alice'), 'orders/o-alice'), { totalCents: 1 }));
    await assertFails(updateDoc(doc(as('admin'), 'orders/o-alice'), { status: 'ready' }));
  });
  it('admin reads all orders', async () => {
    await assertSucceeds(getDoc(doc(as('admin'), 'orders/o-bob')));
  });
  it('CHANGE 6: suspended customers cannot read', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'orders', 'o-sus'), { customerId: 'suspended', status: 'in_production' });
    });
    await assertFails(getDoc(doc(as('suspended'), 'orders/o-sus')));
  });
});

describe('productionOrders/{id}', () => {
  it('worker and admin read; customers and visitors cannot', async () => {
    await assertSucceeds(getDoc(doc(as('worker'), 'productionOrders/o-alice')));
    await assertSucceeds(getDoc(doc(as('admin'), 'productionOrders/o-alice')));
    await assertFails(getDoc(doc(as('alice'), 'productionOrders/o-alice')));
    await assertFails(getDoc(doc(as(null), 'productionOrders/o-alice')));
  });
  it('a step needs the server time, the order mirror and the right order (see spark.test.ts)', async () => {
    await assertFails(updateDoc(doc(as('worker'), 'productionOrders/o-alice'), { 'production.cutAt': 1 }));
    await assertFails(updateDoc(doc(as('admin'), 'productionOrders/o-alice'), { stage: 'done' }));
  });
});

describe('ledger/{id}', () => {
  it('customer reads own entries only; admin reads all; only valid linked entries are written', async () => {
    await assertSucceeds(getDoc(doc(as('alice'), 'ledger/l-alice')));
    await assertFails(getDoc(doc(as('alice'), 'ledger/l-bob')));
    await assertFails(getDoc(doc(as('worker'), 'ledger/l-alice')));
    await assertSucceeds(getDoc(doc(as('admin'), 'ledger/l-bob')));
    await assertFails(setDoc(doc(as('admin'), 'ledger/new'), { customerId: 'alice', amountCents: -1 }));
    await assertFails(deleteDoc(doc(as('admin'), 'ledger/l-alice')));
  });
});

describe('sessions/{uid}', () => {
  it('closed: sessions are enforced from the token (auth_time) and users/{uid}.signedOutAt', async () => {
    await assertFails(setDoc(doc(as('alice'), 'sessions/alice'), { lastSeenAt: serverTimestamp() }));
    await assertFails(getDoc(doc(as('alice'), 'sessions/alice')));
  });
});

describe('settings, publicConfig, stats, securityEvents, internal collections', () => {
  it('settings: admin only', async () => {
    await assertSucceeds(updateDoc(doc(as('admin'), 'settings/delivery'), { baseDays: 3 }));
    await assertFails(getDoc(doc(as('alice'), 'settings/delivery')));
  });
  it('publicConfig: anyone reads; only known fields are written', async () => {
    await assertSucceeds(getDoc(doc(as(null), 'publicConfig/delivery')));
    await assertFails(updateDoc(doc(as('admin'), 'publicConfig/delivery'), { secret: 1 }));
    await assertFails(updateDoc(doc(as('alice'), 'publicConfig/delivery'), { openOrders: 0 }));
  });
  it('stats and securityEvents: admin read only', async () => {
    await assertSucceeds(getDoc(doc(as('admin'), 'stats/production')));
    await assertFails(getDoc(doc(as('worker'), 'stats/production')));
    await assertSucceeds(getDoc(doc(as('admin'), 'securityEvents/e1')));
    await assertFails(getDoc(doc(as('alice'), 'securityEvents/e1')));
    await assertFails(setDoc(doc(as('admin'), 'securityEvents/x'), { type: 'fake' }));
  });
  it('rateLimits and idempotency: closed to every client', async () => {
    await assertFails(getDoc(doc(as('admin'), 'rateLimits/k')));
    await assertFails(getDoc(doc(as('alice'), 'idempotency/alice_k')));
  });
});

describe('legacy products and payments', () => {
  it('CHANGE 2: customers can no longer touch product quantity; admin read-only', async () => {
    await assertFails(updateDoc(doc(as('alice'), 'products/p1'), { quantity: 9 }));
    await assertFails(getDoc(doc(as('alice'), 'products/p1')));
    await assertSucceeds(getDoc(doc(as('admin'), 'products/p1')));
    await assertFails(updateDoc(doc(as('admin'), 'products/p1'), { quantity: 9 }));
    await assertSucceeds(getDoc(doc(as('admin'), 'payments/pay1')));
    await assertFails(getDoc(doc(as('alice'), 'payments/pay1')));
  });
});
