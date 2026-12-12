/**
 * T145 — The writes the admin app and the factory screen send (Spark plan: no Cloud
 * Functions), sent here with the Firebase client SDK signed in as that seed user, so the
 * emulator's REAL firestore.rules decide. Same document shapes as
 * lib/core/services/operations_client.dart (whose logic is unit-tested in Dart).
 * Prices use @lf/shared, which the Dart port matches through the shared fixtures.
 */
import { computeCartTotals, priceCartLine, type CartLine, type Offer, type PricedModel } from '@lf/shared';
import { deleteApp, initializeApp, type FirebaseApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, signInWithEmailAndPassword } from 'firebase/auth';
import {
  collection,
  connectFirestoreEmulator,
  deleteField,
  doc,
  getDoc,
  getDocs,
  getFirestore,
  query,
  runTransaction,
  serverTimestamp,
  Timestamp,
  where,
  type Firestore,
} from 'firebase/firestore';

import { orderLineFrom } from '../../src/lib/place-order';
import { PROJECT, seedAccount } from './emulator';

export interface Session {
  uid: string;
  name: string;
  role: string;
  db: Firestore;
  close(): Promise<void>;
}

let n = 0;
export async function signInAs(role: 'admin' | 'worker' | 'customer', verified?: boolean): Promise<Session> {
  const a = seedAccount(role, verified);
  const app: FirebaseApp = initializeApp({ projectId: PROJECT, apiKey: 'demo-api-key' }, `e2e-${role}-${n++}`);
  const auth = getAuth(app);
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  const db = getFirestore(app);
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
  await signInWithEmailAndPassword(auth, a.email, a.password);
  const me = (await getDoc(doc(db, 'users', a.uid))).data()!;
  return { uid: a.uid, name: String(me.name), role: String(me.role), db, close: () => deleteApp(app) };
}

const by = (s: Session) => ({ uid: s.uid, name: s.name });
const actor = (s: Session) => ({ uid: s.uid, role: s.role });
const yearAhead = () => Timestamp.fromMillis(Date.now() + 365 * 86_400_000);

/** approveOrder: final price from the catalog, charge, account, factory copy, number, event. */
export async function approveOrder(admin: Session, orderId: string): Promise<{ totalCents: number }> {
  const { db } = admin;
  const offers = (await getDocs(query(collection(db, 'offers'), where('isActive', '==', true)))).docs.map((d) => {
    const o = d.data();
    return { ...o, id: d.id, startsAt: o.startsAt.toMillis(), endsAt: o.endsAt.toMillis() } as Offer;
  });
  return runTransaction(db, async (tx) => {
    const orderRef = doc(db, 'orders', orderId);
    const order = (await tx.get(orderRef)).data()!;
    const customerRef = doc(db, 'users', order.customerId);
    const customer = (await tx.get(customerRef)).data()!;
    const lines = order.lines as CartLine[];
    const models: Record<string, PricedModel> = {};
    for (const id of new Set(lines.flatMap((l) => (l.kind === 'model' ? [l.modelId] : l.selections.map((s) => s.modelId))))) {
      models[id] = { ...(await tx.get(doc(db, 'models', id))).data(), id } as PricedModel;
    }
    const counterRef = doc(db, 'counters', 'orders');
    const next = Number((await tx.get(counterRef)).data()?.next ?? 1001);
    const deliveryRef = doc(db, 'publicConfig', 'delivery');
    const open = Number((await tx.get(deliveryRef)).data()?.openOrders ?? 0);

    const priced = lines.map((line) => ({ line, priced: priceCartLine({ line, models, offers, now: Date.now() }) }));
    const totals = computeCartTotals(priced.map((p) => p.priced));
    const chargeRef = doc(collection(db, 'ledger'));
    const charged = totals.totalCents > 0;
    const orderNumber = `LF-${next}`;
    const balance = Number(customer.balanceCents ?? 0) + totals.totalCents;

    tx.update(orderRef, {
      status: 'in_production',
      orderNumber,
      lines: priced.map((p) => orderLineFrom(p.line, p.priced)),
      subtotalCents: totals.subtotalCents,
      discountCents: totals.discountCents,
      totalCents: totals.totalCents,
      approvedAt: serverTimestamp(),
      approvedBy: by(admin),
      ...(charged ? { chargeLedgerId: chargeRef.id } : {}),
      production: {},
    });
    if (charged) {
      tx.set(chargeRef, {
        customerId: order.customerId,
        type: 'order_charge',
        amountCents: totals.totalCents,
        orderId,
        actor: actor(admin),
        balanceAfterCents: balance,
        createdAt: serverTimestamp(),
      });
    }
    tx.update(customerRef, {
      ...(charged
        ? {
            balanceCents: balance,
            totalChargedCents: Number(customer.totalChargedCents ?? 0) + totals.totalCents,
            lastLedgerId: chargeRef.id,
          }
        : {}),
      ...(Number(customer.pendingOrders ?? 0) > 0 ? { pendingOrders: Number(customer.pendingOrders) - 1 } : {}),
      ...(customer.verified !== true ? { verified: true, lastEventId: chargeRef.id } : {}),
    });
    tx.set(doc(db, 'securityEvents', chargeRef.id), {
      type: 'order_approved',
      actor: actor(admin),
      targetUid: order.customerId,
      details: { orderId },
      createdAt: serverTimestamp(),
      expireAt: yearAhead(),
    });
    tx.set(doc(db, 'productionOrders', orderId), {
      orderNumber,
      customerName: order.customerName,
      lines: priced.map(({ priced: p }) => ({
        modelName: p.options!.modelName,
        thicknessLabel: p.options!.thickness.label,
        bodyColor: { name: p.options!.bodyColor.name, hex: p.options!.bodyColor.hex },
        accessoryColor: { name: p.options!.accessoryColor.name, hex: p.options!.accessoryColor.hex },
        quantity: p.quantity,
      })),
      production: {},
      stage: 'cutting',
      queuedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    tx.set(counterRef, { next: next + 1 });
    tx.update(deliveryRef, { openOrders: open + 1, updatedAt: serverTimestamp() });
    return { totalCents: totals.totalCents };
  });
}

const FIELD = { cut: ['cutAt', 'cutBy'], weld: ['weldedAt', 'weldedBy'], paint: ['paintedAt', 'paintedBy'] } as const;
const stageOf = (p: Record<string, unknown>) =>
  !('cutAt' in p) ? 'cutting' : !('weldedAt' in p) ? 'welding' : !('paintedAt' in p) ? 'painting' : 'done';

/** advanceProductionStep, as the factory screen sends it (the worker never reads the order). */
export async function advanceStep(worker: Session, orderId: string, step: keyof typeof FIELD): Promise<void> {
  const { db } = worker;
  await runTransaction(db, async (tx) => {
    const prodRef = doc(db, 'productionOrders', orderId);
    const prod = (await tx.get(prodRef)).data()!;
    const production = { ...(prod.production ?? {}) } as Record<string, unknown>;
    const deliveryRef = doc(db, 'publicConfig', 'delivery');
    const open = step === 'paint' ? Number((await tx.get(deliveryRef)).data()?.openOrders ?? 0) : 0;
    const [at, who] = FIELD[step];
    const next = { ...production, [at]: serverTimestamp(), [who]: by(worker) };
    const lastStep = { step, at: serverTimestamp(), by: by(worker) };
    tx.update(prodRef, { production: next, lastStep, stage: stageOf({ ...production, [at]: 1 }), updatedAt: serverTimestamp() });
    tx.update(doc(db, 'orders', orderId), {
      production: next,
      lastStep,
      ...(step === 'paint' ? { status: 'ready', readyAt: serverTimestamp() } : {}),
    });
    if (step === 'paint' && open > 0) tx.update(deliveryRef, { openOrders: open - 1, updatedAt: serverTimestamp() });
  });
}

/** recordPayment: a negative ledger entry with the balance moved in the same batch. */
export async function recordPayment(admin: Session, customerId: string, amountCents: number, key: string) {
  const { db } = admin;
  await runTransaction(db, async (tx) => {
    const userRef = doc(db, 'users', customerId);
    const c = (await tx.get(userRef)).data()!;
    const balance = Number(c.balanceCents ?? 0) - amountCents;
    tx.set(doc(db, 'ledger', key), {
      customerId,
      type: 'payment',
      amountCents: -amountCents,
      actor: actor(admin),
      balanceAfterCents: balance,
      createdAt: serverTimestamp(),
    });
    tx.update(userRef, {
      balanceCents: balance,
      totalPaidCents: Number(c.totalPaidCents ?? 0) + amountCents,
      lastLedgerId: key,
    });
    tx.set(doc(db, 'securityEvents', key), {
      type: 'payment_recorded',
      actor: actor(admin),
      targetUid: customerId,
      details: { amountCents: -amountCents },
      createdAt: serverTimestamp(),
      expireAt: yearAhead(),
    });
  });
}

/** The website's order batch (src/lib/place-order.ts): order + pendingOrders + empty cart. */
export async function placeOrder(customer: Session, lines: CartLine[]): Promise<string> {
  const { db } = customer;
  const ref = doc(collection(db, 'orders'));
  await runTransaction(db, async (tx) => {
    const userRef = doc(db, 'users', customer.uid);
    const me = (await tx.get(userRef)).data()!;
    tx.set(ref, {
      customerId: customer.uid,
      customerName: me.name,
      customerPhone: me.phone,
      status: 'awaiting_approval',
      lines,
      estimatedTotalCents: 0,
      production: {},
      createdAt: serverTimestamp(),
    });
    tx.update(userRef, { pendingOrders: Number(me.pendingOrders ?? 0) + 1, lastOrderId: ref.id });
  });
  return ref.id;
}

/** undoProductionStep: the last step only, within 5 minutes, by the same worker. */
export async function undoStep(worker: Session, orderId: string): Promise<void> {
  const { db } = worker;
  await runTransaction(db, async (tx) => {
    const ref = doc(db, 'productionOrders', orderId);
    const p = (await tx.get(ref)).data()!;
    const step = p.lastStep.step as keyof typeof FIELD;
    const production = { ...(p.production ?? {}) } as Record<string, unknown>;
    for (const k of FIELD[step]) delete production[k];
    tx.update(ref, { production, lastStep: deleteField(), stage: stageOf(production), updatedAt: serverTimestamp() });
    tx.update(doc(db, 'orders', orderId), { production, lastStep: deleteField() });
  });
}
