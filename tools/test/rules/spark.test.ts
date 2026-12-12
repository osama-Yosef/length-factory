/**
 * T133 — firestore.rules on the Spark plan: one block per write in
 * specs/001-customer-website-orders/contracts/client-writes.md.
 * Every multi-document operation is a batched write, exactly as the website and the
 * admin app send it; the variants prove that a missing or mismatched piece is refused.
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
  deleteField,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  writeBatch,
  type Firestore,
} from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

let env: RulesTestEnvironment;

const DAY = 24 * 60 * 60;
const nowSec = () => Math.floor(Date.now() / 1000);

const profiles = {
  admin: { name: 'مدير', phone: '01000000001', email: 'admin@test.local', role: 'admin', isActive: true },
  worker: { name: 'عامل', phone: '01000000002', email: 'worker@test.local', role: 'worker', isActive: true },
  worker2: { name: 'عامل تاني', phone: '01000000006', email: 'worker2@test.local', role: 'worker', isActive: true },
  alice: {
    name: 'أليس', phone: '01000000003', email: 'alice@test.local', role: 'customer', isActive: true,
    verified: true, balanceCents: 5000, totalChargedCents: 5000, totalPaidCents: 0, pendingOrders: 0,
  },
  bob: {
    name: 'بوب', phone: '01000000004', email: 'bob@test.local', role: 'customer', isActive: true,
    verified: false, balanceCents: 0, totalChargedCents: 0, totalPaidCents: 0, pendingOrders: 0,
  },
};
type Who = keyof typeof profiles | 'newbie';

/** A signed-in client; `authAgeSec` = how long ago the user signed in. */
const as = (uid: Who, authAgeSec = 60): Firestore =>
  env
    .authenticatedContext(uid, {
      auth_time: nowSec() - authAgeSec,
      email: uid === 'newbie' ? 'newbie@test.local' : profiles[uid].email,
    })
    .firestore() as unknown as Firestore;

const actor = (uid: keyof typeof profiles) => ({ uid, role: profiles[uid].role });
const by = (uid: keyof typeof profiles) => ({ uid, name: profiles[uid].name });
const expireAt = () => Timestamp.fromMillis(Date.now() + 365 * DAY * 1000);
const choice = { lineId: 'l1', kind: 'model', modelId: 'm1', thicknessId: 't10', bodyColorId: 'b1', accessoryColorId: 'a1', quantity: 2 };
const snapLine = { ...choice, modelName: 'طوله ساقط', unitPriceCents: 5000, subtotalCents: 10000, discountCents: 0, lineTotalCents: 10000 };
const prodLine = { lineId: 'l1', kind: 'model', modelName: 'طوله ساقط', quantity: 2 };

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-length-factory',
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
    for (const [uid, data] of Object.entries(profiles)) await setDoc(doc(db, 'users', uid), data);
    await setDoc(doc(db, 'orders', 'o-bob'), {
      customerId: 'bob', customerName: 'بوب', customerPhone: '01000000004', lines: [choice],
      estimatedTotalCents: 10000, status: 'awaiting_approval', createdAt: Timestamp.now(),
    });
    await setDoc(doc(db, 'orders', 'o-alice'), {
      customerId: 'alice', orderNumber: 'LF-1000', lines: [snapLine], subtotalCents: 5000, discountCents: 0,
      totalCents: 5000, status: 'in_production', production: {}, chargeLedgerId: 'l-alice',
    });
    await setDoc(doc(db, 'productionOrders', 'o-alice'), {
      orderNumber: 'LF-1000', customerName: 'أليس', lines: [prodLine], production: {}, stage: 'cutting',
    });
    await setDoc(doc(db, 'ledger', 'l-alice'), { customerId: 'alice', type: 'order_charge', amountCents: 5000, orderId: 'o-alice' });
    await setDoc(doc(db, 'counters', 'orders'), { next: 1001 });
    await setDoc(doc(db, 'publicConfig', 'delivery'), { openOrders: 1, baseDays: 3, maxDays: 8, ordersPerExtraDay: 5 });
    await setDoc(doc(db, 'carts', 'bob'), { lines: [choice] });
  });
});

const seed = (fn: (db: Firestore) => Promise<void>) =>
  env.withSecurityRulesDisabled((ctx) => fn(ctx.firestore() as unknown as Firestore));

// ─────────────────────────────────────────────────────────────────────────────
describe('sign-up (was registerCustomer)', () => {
  const profile = {
    name: 'جديد', phone: '01222222222', email: 'newbie@test.local', role: 'customer', isActive: true,
    verified: false, balanceCents: 0, totalChargedCents: 0, totalPaidCents: 0, pendingOrders: 0,
  };
  it('a new user creates exactly a zero-balance, unverified customer profile', async () => {
    await assertSucceeds(setDoc(doc(as('newbie'), 'users/newbie'), { ...profile, createdAt: serverTimestamp() }));
  });
  it('refuses a balance, a staff role, verified, a foreign email or another uid', async () => {
    const db = as('newbie');
    const ts = { createdAt: serverTimestamp() };
    await assertFails(setDoc(doc(db, 'users/newbie'), { ...profile, ...ts, balanceCents: -50000 }));
    await assertFails(setDoc(doc(db, 'users/newbie'), { ...profile, ...ts, role: 'admin' }));
    await assertFails(setDoc(doc(db, 'users/newbie'), { ...profile, ...ts, verified: true }));
    await assertFails(setDoc(doc(db, 'users/newbie'), { ...profile, ...ts, email: 'alice@test.local' }));
    await assertFails(setDoc(doc(db, 'users/other'), { ...profile, ...ts }));
    await assertFails(setDoc(doc(db, 'users/newbie'), { ...profile, ...ts, extra: 1 }));
  });
});

// ─────────────────────────────────────────────────────────────────────────────
describe('sessions (FR-003 / FR-004, Spark amendment)', () => {
  it('a customer token older than 30 days is refused; a fresh one works', async () => {
    await assertSucceeds(getDoc(doc(as('alice', 29 * DAY), 'orders/o-alice')));
    await assertFails(getDoc(doc(as('alice', 31 * DAY), 'orders/o-alice')));
  });
  it('staff are not limited to 30 days', async () => {
    await assertSucceeds(getDoc(doc(as('worker', 90 * DAY), 'productionOrders/o-alice')));
  });
  it('after "sign out everywhere", tokens issued before it are refused', async () => {
    await assertSucceeds(updateDoc(doc(as('alice', 3600), 'users/alice'), { signedOutAt: serverTimestamp() }));
    await assertFails(getDoc(doc(as('alice', 3600), 'orders/o-alice')));
    await assertFails(updateDoc(doc(as('alice', 3600), 'users/alice'), { signedOutAt: Timestamp.fromMillis(0) }));
  });
  it('the owner still reads their own profile to see why', async () => {
    await assertSucceeds(getDoc(doc(as('alice', 40 * DAY), 'users/alice')));
  });
});

// ─────────────────────────────────────────────────────────────────────────────
describe('placing an order (was placeOrder)', () => {
  const order = (uid: 'alice' | 'bob') => ({
    customerId: uid, customerName: profiles[uid].name, customerPhone: profiles[uid].phone, lines: [choice],
    estimatedTotalCents: 10000, estimatedDays: 4, status: 'awaiting_approval', createdAt: serverTimestamp(),
  });
  const place = (uid: 'alice' | 'bob', key: string, o: Record<string, unknown>, pending = 1) => {
    const db = as(uid);
    const b = writeBatch(db);
    b.set(doc(db, 'orders', key), o);
    b.update(doc(db, 'users', uid), { pendingOrders: pending, lastOrderId: key });
    b.set(doc(db, 'carts', uid), { lines: [], updatedAt: serverTimestamp() });
    return b.commit();
  };

  it('order + pending counter + empty cart in one batch', async () => {
    await assertSucceeds(place('bob', 'k1', order('bob')));
  });
  it('refuses any price, another status, or a spoofed name', async () => {
    await assertFails(place('bob', 'k1', { ...order('bob'), totalCents: 1 }));
    await assertFails(place('bob', 'k1', { ...order('bob'), status: 'in_production' }));
    await assertFails(place('bob', 'k1', { ...order('bob'), customerName: 'مدير المصنع' }));
    await assertFails(place('bob', 'k1', { ...order('bob'), customerId: 'alice' }));
  });
  it('the order and the counter must come together', async () => {
    const db = as('bob');
    await assertFails(setDoc(doc(db, 'orders', 'k1'), order('bob')));
    await assertFails(updateDoc(doc(db, 'users', 'bob'), { pendingOrders: 1, lastOrderId: 'k1' }));
    await assertFails(place('bob', 'k1', order('bob'), 2));
  });
  it('an unverified customer has at most 3 orders awaiting approval; verified has no limit', async () => {
    await seed((db) => updateDoc(doc(db, 'users/bob'), { pendingOrders: 3 }));
    await assertFails(place('bob', 'k4', order('bob'), 4));
    await seed((db) => updateDoc(doc(db, 'users/alice'), { pendingOrders: 9 }));
    await assertSucceeds(place('alice', 'k10', order('alice'), 10));
  });
  it('the same key cannot be used twice', async () => {
    await assertSucceeds(place('bob', 'k1', order('bob')));
    await assertFails(place('bob', 'k1', order('bob'), 2));
  });
});

// ─────────────────────────────────────────────────────────────────────────────
describe('approval (was approveOrder)', () => {
  const approve = (o: {
    total?: number; charge?: number; balance?: number; withProd?: boolean; withEvent?: boolean; as?: 'admin' | 'worker';
  } = {}) => {
    const total = o.total ?? 10000;
    const db = as(o.as ?? 'admin');
    const b = writeBatch(db);
    b.update(doc(db, 'orders', 'o-bob'), {
      status: 'in_production', orderNumber: 'LF-1001', lines: [snapLine], subtotalCents: total, discountCents: 0,
      totalCents: total, approvedAt: serverTimestamp(), approvedBy: by('admin'), chargeLedgerId: 'c1', production: {},
    });
    b.set(doc(db, 'ledger', 'c1'), {
      customerId: 'bob', type: 'order_charge', amountCents: o.charge ?? total, orderId: 'o-bob',
      actor: actor('admin'), balanceAfterCents: o.balance ?? total, createdAt: serverTimestamp(),
    });
    b.update(doc(db, 'users', 'bob'), {
      balanceCents: o.balance ?? total, totalChargedCents: o.balance ?? total, lastLedgerId: 'c1',
      pendingOrders: 0, verified: true, lastEventId: 'c1',
    });
    if (o.withEvent !== false) {
      b.set(doc(db, 'securityEvents', 'c1'), {
        type: 'order_approved', actor: actor('admin'), targetUid: 'bob', details: { orderId: 'o-bob' },
        createdAt: serverTimestamp(), expireAt: expireAt(),
      });
    }
    if (o.withProd !== false) {
      b.set(doc(db, 'productionOrders', 'o-bob'), {
        orderNumber: 'LF-1001', customerName: 'بوب', lines: [prodLine], production: {}, stage: 'cutting',
        queuedAt: serverTimestamp(), updatedAt: serverTimestamp(),
      });
    }
    b.update(doc(db, 'counters', 'orders'), { next: 1002 });
    b.update(doc(db, 'publicConfig', 'delivery'), { openOrders: 2, updatedAt: serverTimestamp() });
    return b.commit();
  };

  it('order + charge + balance + factory copy + number + event in one batch', async () => {
    await assertSucceeds(approve());
  });
  it('the charge must equal the order total, and the balance must follow', async () => {
    await assertFails(approve({ charge: 9000 }));
    await assertFails(approve({ balance: 1 }));
  });
  it('refused without the factory copy or the security event', async () => {
    await assertFails(approve({ withProd: false }));
    await assertFails(approve({ withEvent: false }));
  });
  it('a worker cannot approve', async () => {
    await assertFails(approve({ as: 'worker' }));
  });
  it('the factory copy may not carry prices', async () => {
    const db = as('admin');
    const b = writeBatch(db);
    b.set(doc(db, 'productionOrders', 'o-bob'), {
      orderNumber: 'LF-1001', customerName: 'بوب', lines: [prodLine], production: {}, stage: 'cutting',
      queuedAt: serverTimestamp(), totalCents: 10000,
    });
    await assertFails(b.commit());
  });
  it('reject: awaiting → rejected with a reason, one pending order less', async () => {
    const db = as('admin');
    const b = writeBatch(db);
    b.update(doc(db, 'orders', 'o-bob'), {
      status: 'rejected', rejectionReason: 'اللون مش متاح', rejectedAt: serverTimestamp(), rejectedBy: by('admin'),
    });
    await seed((d) => updateDoc(doc(d, 'users/bob'), { pendingOrders: 1 }));
    b.update(doc(db, 'users', 'bob'), { pendingOrders: 0 });
    await assertSucceeds(b.commit());
    await assertFails(
      updateDoc(doc(as('admin'), 'orders/o-alice'), {
        status: 'rejected', rejectionReason: 'x', rejectedAt: serverTimestamp(), rejectedBy: by('admin'),
      }),
    );
  });
});

// ─────────────────────────────────────────────────────────────────────────────
describe('payments and adjustments (was recordPayment / adjustBalance)', () => {
  const pay = (o: { id?: string; amount?: number; balance?: number; type?: string; reason?: string; as?: Who; event?: boolean } = {}) => {
    const id = o.id ?? 'p1';
    const amount = o.amount ?? -5000;
    const balance = o.balance ?? 5000 + amount;
    const db = as(o.as ?? 'admin');
    const b = writeBatch(db);
    b.set(doc(db, 'ledger', id), {
      customerId: 'alice', type: o.type ?? 'payment', amountCents: amount, actor: actor('admin'),
      balanceAfterCents: balance, createdAt: serverTimestamp(), ...(o.reason ? { reason: o.reason } : {}),
    });
    const charge = (o.type ?? 'payment') !== 'payment' && amount > 0;
    b.update(doc(db, 'users', 'alice'), {
      balanceCents: balance,
      ...(charge ? { totalChargedCents: 5000 + amount } : { totalPaidCents: -amount }),
      lastLedgerId: id,
    });
    if (o.event !== false) {
      b.set(doc(db, 'securityEvents', id), {
        type: 'payment_recorded', actor: actor('admin'), targetUid: 'alice', createdAt: serverTimestamp(), expireAt: expireAt(),
      });
    }
    return b.commit();
  };

  it('a payment lowers the balance by exactly its amount', async () => {
    await assertSucceeds(pay());
    const alice = await getDoc(doc(as('admin'), 'users/alice'));
    expect(alice.data()?.balanceCents).toBe(0);
  });
  it('a balance that does not match the entry is refused', async () => {
    await assertFails(pay({ balance: -100000 }));
  });
  it('a positive payment, a reused entry id or a missing event is refused', async () => {
    await assertFails(pay({ amount: 5000 }));
    await assertFails(pay({ id: 'l-alice' }));
    await assertFails(pay({ event: false }));
  });
  it('customers and workers cannot record payments', async () => {
    await assertFails(pay({ as: 'alice' }));
    await assertFails(pay({ as: 'worker' }));
  });
  it('an adjustment needs a written reason', async () => {
    await assertFails(pay({ type: 'adjustment', amount: 1000 }));
    await assertSucceeds(pay({ type: 'adjustment', amount: 1000, reason: 'تصحيح فاتورة' }));
  });
  it('ledger entries are never edited or deleted', async () => {
    await assertFails(updateDoc(doc(as('admin'), 'ledger/l-alice'), { amountCents: 1 }));
  });
});

// ─────────────────────────────────────────────────────────────────────────────
describe('customer status (was setCustomerActive / setCustomerVerified)', () => {
  it('suspending a customer needs a security event in the same batch', async () => {
    await assertFails(updateDoc(doc(as('admin'), 'users/alice'), { isActive: false }));
    const db = as('admin');
    const b = writeBatch(db);
    b.update(doc(db, 'users', 'alice'), { isActive: false, lastEventId: 'e-sus' });
    b.set(doc(db, 'securityEvents', 'e-sus'), {
      type: 'customer_suspended', actor: actor('admin'), targetUid: 'alice', createdAt: serverTimestamp(), expireAt: expireAt(),
    });
    await assertSucceeds(b.commit());
    await assertFails(getDoc(doc(as('alice'), 'orders/o-alice')));
  });
  it('staff isActive needs no event', async () => {
    await assertSucceeds(updateDoc(doc(as('admin'), 'users/worker2'), { isActive: false }));
  });
});

// ─────────────────────────────────────────────────────────────────────────────
describe('production steps (was advance / undo / setWorkerNote)', () => {
  const step = (s: 'cut' | 'weld' | 'paint', production: Record<string, unknown>, who: 'worker' | 'worker2' = 'worker', o: { mirror?: boolean } = {}) => {
    const db = as(who);
    const lastStep = { step: s, at: serverTimestamp(), by: by(who) };
    const b = writeBatch(db);
    const prodUpdate: Record<string, unknown> = {
      production, lastStep, stage: s === 'paint' ? 'done' : s === 'cut' ? 'welding' : 'painting', updatedAt: serverTimestamp(),
    };
    b.update(doc(db, 'productionOrders', 'o-alice'), o.mirror === false ? { ...prodUpdate, production: {} } : prodUpdate);
    b.update(doc(db, 'orders', 'o-alice'), {
      production, lastStep, ...(s === 'paint' ? { status: 'ready', readyAt: serverTimestamp() } : {}),
    });
    if (s === 'paint') b.update(doc(db, 'publicConfig', 'delivery'), { openOrders: 0, updatedAt: serverTimestamp() });
    return b.commit();
  };
  const cut = { cutAt: serverTimestamp(), cutBy: by('worker') };

  it('cut → weld → paint in order; paint makes the order ready', async () => {
    await assertSucceeds(step('cut', cut));
    const afterCut = (await getDoc(doc(as('worker'), 'productionOrders/o-alice'))).data()!.production;
    await assertSucceeds(step('weld', { ...afterCut, weldedAt: serverTimestamp(), weldedBy: by('worker') }));
    const afterWeld = (await getDoc(doc(as('worker'), 'productionOrders/o-alice'))).data()!.production;
    await assertSucceeds(step('paint', { ...afterWeld, paintedAt: serverTimestamp(), paintedBy: by('worker') }));
    expect((await getDoc(doc(as('admin'), 'orders/o-alice'))).data()?.status).toBe('ready');
  });
  it('weld before cut, a client time, someone else as "by", or no mirror is refused', async () => {
    await assertFails(step('weld', { weldedAt: serverTimestamp(), weldedBy: by('worker') }));
    await assertFails(step('cut', { cutAt: Timestamp.fromMillis(0), cutBy: by('worker') }));
    await assertFails(step('cut', { cutAt: serverTimestamp(), cutBy: by('worker2') }));
    await assertFails(step('cut', cut, 'worker', { mirror: false }));
  });
  it('a worker never reads the order (prices) and cannot touch its price fields', async () => {
    await assertFails(getDoc(doc(as('worker'), 'orders/o-alice')));
    await assertFails(updateDoc(doc(as('worker'), 'orders/o-alice'), { totalCents: 0 }));
  });

  const undo = (who: 'worker' | 'worker2') => {
    const db = as(who);
    const b = writeBatch(db);
    b.update(doc(db, 'productionOrders', 'o-alice'), {
      production: {}, lastStep: deleteField(), stage: 'cutting', updatedAt: serverTimestamp(),
    });
    b.update(doc(db, 'orders', 'o-alice'), { production: {}, lastStep: deleteField() });
    return b.commit();
  };
  it('undo: the same worker, the last step, within 5 minutes', async () => {
    await assertSucceeds(step('cut', cut));
    await assertFails(undo('worker2'));
    await assertSucceeds(undo('worker'));
    await assertFails(undo('worker')); // nothing left to undo
  });
  it('undo after 5 minutes is refused', async () => {
    const old = Timestamp.fromMillis(Date.now() - 6 * 60 * 1000);
    const production = { cutAt: old, cutBy: by('worker') };
    const lastStep = { step: 'cut', at: old, by: by('worker') };
    await seed(async (db) => {
      await updateDoc(doc(db, 'productionOrders/o-alice'), { production, lastStep, stage: 'welding' });
      await updateDoc(doc(db, 'orders/o-alice'), { production, lastStep });
    });
    await assertFails(undo('worker'));
  });
  it('worker note ≤ 500 characters, on both copies', async () => {
    const db = as('worker');
    const b = writeBatch(db);
    b.update(doc(db, 'productionOrders', 'o-alice'), { workerNote: 'اللون غامق', updatedAt: serverTimestamp() });
    b.update(doc(db, 'orders', 'o-alice'), { workerNote: 'اللون غامق' });
    await assertSucceeds(b.commit());
    await assertFails(updateDoc(doc(as('worker'), 'orders/o-alice'), { workerNote: 'x'.repeat(501) }));
  });
});

// ─────────────────────────────────────────────────────────────────────────────
describe('deliver and cancel (was markDelivered / cancelOrder)', () => {
  it('deliver: ready → delivered and the factory copy is removed', async () => {
    await seed((db) => updateDoc(doc(db, 'orders/o-alice'), { status: 'ready' }));
    const db = as('admin');
    const deliver = { status: 'delivered', deliveredAt: serverTimestamp(), deliveredBy: by('admin') };
    await assertFails(updateDoc(doc(db, 'orders/o-alice'), deliver));
    const b = writeBatch(db);
    b.update(doc(db, 'orders', 'o-alice'), deliver);
    b.delete(doc(db, 'productionOrders', 'o-alice'));
    await assertSucceeds(b.commit());
  });
  it('cancel a charged order: the reversal gives back exactly the total', async () => {
    const cancel = (amount: number) => {
      const db = as('admin');
      const b = writeBatch(db);
      b.update(doc(db, 'orders', 'o-alice'), {
        status: 'cancelled', cancelReason: 'العميل لغى', cancelledAt: serverTimestamp(), cancelledBy: by('admin'),
        cancelledFrom: 'in_production', reversalLedgerId: 'r1',
      });
      b.set(doc(db, 'ledger', 'r1'), {
        customerId: 'alice', type: 'order_reversal', amountCents: amount, orderId: 'o-alice', actor: actor('admin'),
        balanceAfterCents: 5000 + amount, createdAt: serverTimestamp(),
      });
      b.update(doc(db, 'users', 'alice'), { balanceCents: 5000 + amount, totalChargedCents: 5000 + amount, lastLedgerId: 'r1' });
      b.set(doc(db, 'securityEvents', 'r1'), {
        type: 'order_cancelled', actor: actor('admin'), targetUid: 'alice', createdAt: serverTimestamp(), expireAt: expireAt(),
      });
      b.delete(doc(db, 'productionOrders', 'o-alice'));
      b.update(doc(db, 'publicConfig', 'delivery'), { openOrders: 0, updatedAt: serverTimestamp() });
      return b.commit();
    };
    await assertFails(cancel(-1000));
    await assertSucceeds(cancel(-5000));
  });
});

// ─────────────────────────────────────────────────────────────────────────────
describe('catalog, offers, counters, public config', () => {
  it('publicCatalog: anyone reads, only the admin writes', async () => {
    await assertSucceeds(setDoc(doc(as('admin'), 'publicCatalog/current'), { models: [], offers: [], updatedAt: serverTimestamp() }));
    await assertSucceeds(getDoc(doc(env.unauthenticatedContext().firestore() as unknown as Firestore, 'publicCatalog/current')));
    await assertFails(setDoc(doc(as('alice'), 'publicCatalog/current'), { models: [], offers: [], updatedAt: serverTimestamp() }));
  });
  it('offers are validated: percent ≤ 90, dates in order', async () => {
    const offer = {
      kind: 'discount', title: 'خصم الشتا', modelIds: ['m1'], discountType: 'percent', value: 20, isActive: true,
      startsAt: Timestamp.fromMillis(Date.now()), endsAt: Timestamp.fromMillis(Date.now() + DAY * 1000),
    };
    await assertSucceeds(setDoc(doc(as('admin'), 'offers/x'), offer));
    await assertFails(setDoc(doc(as('admin'), 'offers/y'), { ...offer, value: 95 }));
    await assertFails(setDoc(doc(as('admin'), 'offers/z'), { ...offer, endsAt: offer.startsAt }));
  });
  it('order numbers move by one; workers move open orders by one', async () => {
    await assertFails(updateDoc(doc(as('admin'), 'counters/orders'), { next: 1005 }));
    await assertFails(updateDoc(doc(as('worker'), 'publicConfig/delivery'), { openOrders: 50, updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(as('alice'), 'publicConfig/delivery'), { openOrders: 0, updatedAt: serverTimestamp() }));
  });
});
