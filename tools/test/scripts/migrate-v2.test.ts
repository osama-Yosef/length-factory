/**
 * T026 — migrateV2 against the Firestore emulator with legacy (v1) fixtures.
 * Run with: npm run test:integration -w functions
 */
import { deleteApp, initializeApp, type App } from 'firebase-admin/app';
import { getFirestore, Timestamp, type Firestore } from 'firebase-admin/firestore';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { migrateV2 } from '../../src/migration/migrateV2.js';

let app: App;
let db: Firestore;

beforeAll(() => {
  if (!process.env.FIRESTORE_EMULATOR_HOST) throw new Error('Run with the Firestore emulator');
  app = initializeApp({ projectId: 'demo-length-factory' }, 'migrate-test');
  db = getFirestore(app);
});

afterAll(async () => {
  await deleteApp(app);
});

async function clear(): Promise<void> {
  for (const col of ['users', 'orders', 'payments', 'ledger', 'productionOrders', 'publicConfig', 'publicCatalog']) {
    const snap = await db.collection(col).get();
    await Promise.all(snap.docs.map((d) => d.ref.delete()));
  }
}

const t = (iso: string) => Timestamp.fromDate(new Date(iso));

async function seedLegacy(): Promise<void> {
  // ok: charged 300.50 (o1) + 100 (o2) − paid 150 = 250.50
  await db.doc('users/ok').set({ name: 'عميل مظبوط', role: 'customer', balance: 250.5, isActive: true });
  // bad: history says 100 but the legacy balance says 120 → mismatch of +20 EGP
  await db.doc('users/bad').set({ name: 'عميل فيه فرق', role: 'customer', balance: 120, isActive: true });
  await db.doc('users/admin').set({ name: 'مدير', role: 'admin', isActive: true });

  const item = (price: number, qty: number) => ({ productId: 'p1', productName: 'منتج قديم', productImage: 'https://x/y.png', unitPrice: price, quantity: qty });
  await db.doc('orders/o1').set({ orderNumber: 'A1', customerId: 'ok', customerName: 'عميل مظبوط', items: [item(150.25, 2)], totalPrice: 300.5, status: 'pending', paymentStatus: 'unpaid', createdAt: t('2026-10-01T10:00:00Z') });
  await db.doc('orders/o2').set({ orderNumber: 'A2', customerId: 'ok', customerName: 'عميل مظبوط', items: [item(100, 1)], totalPrice: 100, status: 'completed', paymentStatus: 'paid', createdAt: t('2026-09-01T10:00:00Z'), completedAt: t('2026-09-05T10:00:00Z') });
  await db.doc('orders/o3').set({ orderNumber: 'A3', customerId: 'ok', customerName: 'عميل مظبوط', items: [item(999, 1)], totalPrice: 999, status: 'cancelled', paymentStatus: 'unpaid', createdAt: t('2026-09-02T10:00:00Z') });
  await db.doc('orders/o4').set({ orderNumber: 'A4', customerId: 'bad', customerName: 'عميل فيه فرق', items: [item(100, 1)], totalPrice: 100, status: 'preparing', paymentStatus: 'unpaid', workerNote: 'ملاحظة', createdAt: t('2026-10-02T10:00:00Z') });
  await db.doc('payments/pay1').set({ customerId: 'ok', amount: 150, date: t('2026-09-10T10:00:00Z'), adminId: 'admin', adminName: 'مدير' });
}

beforeEach(async () => {
  await clear();
  await seedLegacy();
});

describe('migrateV2', () => {
  it('dry run reports the mismatch and writes nothing', async () => {
    const report = await migrateV2(db, { dryRun: true, reconcile: false });
    expect(report.mismatches).toEqual([
      { uid: 'bad', name: 'عميل فيه فرق', legacyBalanceCents: 12000, ledgerSumCents: 10000, diffCents: 2000 },
    ]);
    expect(report.customers).toBe(2);
    expect((await db.collection('ledger').get()).size).toBe(0);
    expect((await db.doc('orders/o1').get()).data()?.status).toBe('pending');
  });

  it('a real run without --reconcile refuses while mismatches exist', async () => {
    const report = await migrateV2(db, { dryRun: false, reconcile: false });
    expect(report.aborted).toBe(true);
    expect((await db.collection('ledger').get()).size).toBe(0);
  });

  it('maps statuses, builds ledger and production copies, and keeps balances exact', async () => {
    const report = await migrateV2(db, { dryRun: false, reconcile: true });
    expect(report.aborted).toBe(false);
    expect(report.ordersMapped).toEqual({
      'pending→in_production': 1,
      'completed→delivered': 1,
      'cancelled→cancelled': 1,
      'preparing→in_production': 1,
    });

    const o1 = (await db.doc('orders/o1').get()).data()!;
    expect(o1.status).toBe('in_production');
    expect(o1.legacy).toBe(true);
    expect(o1.totalCents).toBe(30050);
    expect(o1.lines[0]).toMatchObject({ unitPriceCents: 15025, quantity: 2, lineTotalCents: 30050 });
    expect((await db.doc('orders/o2').get()).data()!.status).toBe('delivered');
    expect((await db.doc('orders/o3').get()).data()!.status).toBe('cancelled');

    // production copies for active orders only, with no price fields
    const prod = await db.collection('productionOrders').get();
    expect(prod.docs.map((d) => d.id).sort()).toEqual(['o1', 'o4']);
    const copy = JSON.stringify(prod.docs.map((d) => d.data()));
    expect(copy).not.toMatch(/Price|Cents|customerId|phone/);
    expect((await db.doc('publicConfig/delivery').get()).data()!.openOrders).toBe(2);
    expect((await db.doc('publicConfig/delivery').get()).data()!.maxDays).toBe(8);
    expect(report.publicCatalog).toBeDefined();
    expect((await db.doc('publicCatalog/current').get()).exists).toBe(true);

    // balances: ok = 250.50, bad = reconciled to its legacy 120.00
    const ok = (await db.doc('users/ok').get()).data()!;
    expect(ok).toMatchObject({ balanceCents: 25050, totalChargedCents: 40050, totalPaidCents: 15000, verified: true });
    expect(ok.balance).toBeUndefined();
    expect(ok.legacyBalance).toBe(250.5);
    const bad = (await db.doc('users/bad').get()).data()!;
    expect(bad.balanceCents).toBe(12000);
    expect((await db.doc('ledger/legacy-reconcile-bad').get()).data()).toMatchObject({ type: 'adjustment', amountCents: 2000 });

    // ledger sum equals balance for every customer (invariant)
    for (const uid of ['ok', 'bad']) {
      const entries = await db.collection('ledger').where('customerId', '==', uid).get();
      const sum = entries.docs.reduce((s, d) => s + (d.data().amountCents as number), 0);
      expect(sum).toBe((await db.doc(`users/${uid}`).get()).data()!.balanceCents);
    }
  });

  it('is idempotent: a second run changes nothing', async () => {
    await migrateV2(db, { dryRun: false, reconcile: true });
    const before = (await db.collection('ledger').get()).size;
    const second = await migrateV2(db, { dryRun: false, reconcile: true });
    expect(second.mismatches).toEqual([]);
    expect((await db.collection('ledger').get()).size).toBe(before);
    expect((await db.doc('users/ok').get()).data()!.balanceCents).toBe(25050);
    expect((await db.doc('publicConfig/delivery').get()).data()!.openOrders).toBe(2);
  });
});
