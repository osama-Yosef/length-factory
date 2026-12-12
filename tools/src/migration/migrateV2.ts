/**
 * T025 — One-time migration from the legacy (v1) data model to v2 (research.md R14).
 *
 *  1. users (customers): `balance` (EGP double) → `balanceCents` (int), `verified: true`,
 *     `totalChargedCents` / `totalPaidCents` rebuilt from the ledger.
 *  2. orders: legacy statuses → v2 (pending|preparing → in_production, completed → delivered,
 *     cancelled stays), `legacy: true`, `totalCents`, `lines` derived from `items`.
 *  3. productionOrders: a price-free copy for every active order.
 *  4. ledger: `order_charge` per non-cancelled legacy order, `payment` per legacy payment
 *     (deterministic ids → re-running is idempotent).
 *  5. A customer whose ledger sum ≠ legacy balance is REPORTED. A real run refuses to continue
 *     while mismatches exist, unless `reconcile` is set: then an `adjustment` entry closes the gap,
 *     with an explicit reason (the owner approved the dry-run report).
 */
import { DEFAULT_DELIVERY_SETTINGS } from '@lf/shared';
import { FieldValue, Timestamp, type Firestore, type WriteBatch } from 'firebase-admin/firestore';

import { buildPublicCatalog, publishPublicCatalog } from '../lib/public-catalog.js';

export interface MigrationOptions {
  dryRun: boolean;
  reconcile: boolean;
}

export interface BalanceMismatch {
  uid: string;
  name: string;
  legacyBalanceCents: number;
  ledgerSumCents: number;
  diffCents: number;
}

export interface MigrationReport {
  dryRun: boolean;
  customers: number;
  ordersMapped: Record<string, number>;
  productionOrdersCreated: number;
  ledgerEntries: number;
  mismatches: BalanceMismatch[];
  reconciled: number;
  aborted: boolean;
  /** what publicCatalog/current holds after the run (not written on a dry run) */
  publicCatalog?: { models: number; offers: number };
}

const LEGACY_STATUS_MAP: Record<string, string> = {
  pending: 'in_production',
  preparing: 'in_production',
  completed: 'delivered',
  cancelled: 'cancelled',
};

export const toCents = (egp: unknown): number =>
  typeof egp === 'number' && Number.isFinite(egp) ? Math.round(egp * 100) : 0;

interface LegacyItem {
  productId?: string;
  productName?: string;
  productImage?: string;
  unitPrice?: number;
  quantity?: number;
}

type Doc = Record<string, unknown>;

/** Firestore batches are limited to 500 writes. */
class BatchWriter {
  private batch: WriteBatch;
  private count = 0;
  writes = 0;

  constructor(
    private readonly db: Firestore,
    private readonly dryRun: boolean,
  ) {
    this.batch = db.batch();
  }

  set(path: string, data: Doc, merge = false): void {
    this.writes++;
    if (this.dryRun) return;
    this.batch.set(this.db.doc(path), data, { merge });
    this.count++;
  }

  async flushIfFull(): Promise<void> {
    if (this.count >= 400) await this.flush();
  }

  async flush(): Promise<void> {
    if (this.dryRun || this.count === 0) return;
    await this.batch.commit();
    this.batch = this.db.batch();
    this.count = 0;
  }
}

export async function migrateV2(db: Firestore, opts: MigrationOptions): Promise<MigrationReport> {
  const report: MigrationReport = {
    dryRun: opts.dryRun,
    customers: 0,
    ordersMapped: {},
    productionOrdersCreated: 0,
    ledgerEntries: 0,
    mismatches: [],
    reconciled: 0,
    aborted: false,
  };

  const [usersSnap, ordersSnap, paymentsSnap, adjustSnap] = await Promise.all([
    db.collection('users').where('role', '==', 'customer').get(),
    db.collection('orders').get(),
    db.collection('payments').get(),
    db.collection('ledger').where('type', '==', 'adjustment').get(),
  ]);

  // ── Build the ledger in memory (per customer) ───────────────────────────
  const charged = new Map<string, number>();
  const paid = new Map<string, number>();
  const ledger: Array<{ id: string; data: Doc }> = [];

  // Reconcile entries written by an earlier run count as history (keeps re-runs idempotent).
  for (const a of adjustSnap.docs) {
    if (!a.id.startsWith('legacy-reconcile-')) continue;
    const { customerId, amountCents } = a.data() as { customerId: string; amountCents: number };
    if (amountCents > 0) charged.set(customerId, (charged.get(customerId) ?? 0) + amountCents);
    else paid.set(customerId, (paid.get(customerId) ?? 0) - amountCents);
  }

  for (const o of ordersSnap.docs) {
    const d = o.data();
    const legacyStatus = String(d.status ?? '');
    if (!(legacyStatus in LEGACY_STATUS_MAP) && d.legacy !== true) continue; // already a v2 order
    const status = LEGACY_STATUS_MAP[legacyStatus] ?? legacyStatus;
    if (status === 'cancelled') continue;
    const customerId = String(d.customerId);
    const amount = d.totalCents !== undefined ? Number(d.totalCents) : toCents(d.totalPrice);
    charged.set(customerId, (charged.get(customerId) ?? 0) + amount);
    ledger.push({
      id: `legacy-order-${o.id}`,
      data: {
        customerId,
        type: 'order_charge',
        amountCents: amount,
        orderId: o.id,
        reason: 'ترحيل: طلب من النظام القديم',
        actor: { uid: 'migration', name: 'ترحيل البيانات', role: 'system' },
        legacy: true,
        createdAt: d.createdAt ?? Timestamp.now(),
      },
    });
  }

  for (const p of paymentsSnap.docs) {
    const d = p.data();
    const customerId = String(d.customerId);
    const amount = toCents(d.amount);
    paid.set(customerId, (paid.get(customerId) ?? 0) + amount);
    ledger.push({
      id: `legacy-payment-${p.id}`,
      data: {
        customerId,
        type: 'payment',
        amountCents: -amount,
        reason: 'ترحيل: دفعة من النظام القديم',
        ...(d.notes ? { note: String(d.notes).slice(0, 300) } : {}),
        actor: { uid: String(d.adminId ?? 'unknown'), name: String(d.adminName ?? ''), role: 'admin' },
        legacy: true,
        createdAt: d.date ?? Timestamp.now(),
      },
    });
  }

  // ── Compare with legacy balances ────────────────────────────────────────
  const customers = usersSnap.docs.map((u) => {
    const d = u.data();
    const legacyBalanceCents = d.balanceCents !== undefined ? Number(d.balanceCents) : toCents(d.balance);
    const totalCharged = charged.get(u.id) ?? 0;
    const totalPaid = paid.get(u.id) ?? 0;
    return { uid: u.id, name: String(d.name ?? ''), data: d, legacyBalanceCents, totalCharged, totalPaid };
  });
  report.customers = customers.length;

  for (const c of customers) {
    const ledgerSum = c.totalCharged - c.totalPaid;
    if (ledgerSum !== c.legacyBalanceCents) {
      report.mismatches.push({
        uid: c.uid,
        name: c.name,
        legacyBalanceCents: c.legacyBalanceCents,
        ledgerSumCents: ledgerSum,
        diffCents: c.legacyBalanceCents - ledgerSum,
      });
    }
  }

  if (!opts.dryRun && report.mismatches.length > 0 && !opts.reconcile) {
    report.aborted = true;
    return report;
  }

  // ── Write ───────────────────────────────────────────────────────────────
  const w = new BatchWriter(db, opts.dryRun);

  for (const e of ledger) {
    w.set(`ledger/${e.id}`, e.data);
    report.ledgerEntries++;
    await w.flushIfFull();
  }

  for (const c of customers) {
    let totalCharged = c.totalCharged;
    let totalPaid = c.totalPaid;
    const mismatch = report.mismatches.find((m) => m.uid === c.uid);
    if (mismatch && opts.reconcile) {
      // Positive diff = legacy says the customer owes more than the history shows.
      w.set(`ledger/legacy-reconcile-${c.uid}`, {
        customerId: c.uid,
        type: 'adjustment',
        amountCents: mismatch.diffCents,
        reason: 'ترحيل: تسوية فرق رصيد النظام القديم (بموافقة المالك على تقرير الترحيل)',
        actor: { uid: 'migration', name: 'ترحيل البيانات', role: 'system' },
        balanceAfterCents: c.legacyBalanceCents,
        legacy: true,
        createdAt: Timestamp.now(),
      });
      report.ledgerEntries++;
      report.reconciled++;
      if (mismatch.diffCents > 0) totalCharged += mismatch.diffCents;
      else totalPaid += -mismatch.diffCents;
    }
    w.set(
      `users/${c.uid}`,
      {
        balanceCents: totalCharged - totalPaid,
        totalChargedCents: totalCharged,
        totalPaidCents: totalPaid,
        verified: true,
        ...(c.data.balance !== undefined ? { legacyBalance: c.data.balance, balance: FieldValue.delete() } : {}),
        migratedV2: true,
      },
      true,
    );
    await w.flushIfFull();
  }

  let openOrders = 0;
  for (const o of ordersSnap.docs) {
    const d = o.data();
    const legacyStatus = String(d.status ?? '');
    const status = LEGACY_STATUS_MAP[legacyStatus];
    if (!status) {
      if (d.legacy === true && d.status === 'in_production') openOrders++;
      continue; // v2 order or already migrated
    }
    report.ordersMapped[`${legacyStatus}→${status}`] = (report.ordersMapped[`${legacyStatus}→${status}`] ?? 0) + 1;

    const items = (Array.isArray(d.items) ? d.items : []) as LegacyItem[];
    const lines = items.map((it, i) => {
      const unitPriceCents = toCents(it.unitPrice);
      const quantity = Number(it.quantity ?? 0);
      return {
        lineId: `legacy-${i}`,
        kind: 'model',
        modelId: String(it.productId ?? ''),
        modelName: String(it.productName ?? ''),
        quantity,
        unitPriceCents,
        discountCents: 0,
        lineTotalCents: unitPriceCents * quantity,
        legacyImageUrl: String(it.productImage ?? ''),
      };
    });

    w.set(
      `orders/${o.id}`,
      {
        status,
        legacyStatus,
        legacy: true,
        lines,
        totalCents: toCents(d.totalPrice),
        subtotalCents: toCents(d.totalPrice),
        discountCents: 0,
        production: {},
        ...(status === 'delivered' && d.completedAt ? { deliveredAt: d.completedAt } : {}),
        ...(status === 'cancelled' ? { cancelledAt: d.completedAt ?? d.createdAt ?? Timestamp.now() } : {}),
      },
      true,
    );

    if (status === 'in_production') {
      openOrders++;
      w.set(`productionOrders/${o.id}`, {
        orderNumber: String(d.orderNumber ?? o.id),
        customerName: String(d.customerName ?? ''),
        lines: items.map((it) => ({
          modelName: String(it.productName ?? ''),
          thicknessLabel: '—',
          bodyColor: null,
          accessoryColor: null,
          quantity: Number(it.quantity ?? 0),
        })),
        ...(d.customerNote ? { customerNote: String(d.customerNote) } : {}),
        ...(d.workerNote ? { workerNote: String(d.workerNote) } : {}),
        production: {},
        stage: 'cutting',
        queuedAt: d.createdAt ?? Timestamp.now(),
        legacy: true,
      });
      report.productionOrdersCreated++;
    }
    await w.flushIfFull();
  }

  // Spark plan: the delivery settings (from the Functions-era settings/delivery, else the
  // defaults) and the open-orders count live in one public doc the website reads.
  const oldSettings = (await db.doc('settings/delivery').get()).data() ?? {};
  const current = (await db.doc('publicConfig/delivery').get()).data() ?? {};
  w.set(
    'publicConfig/delivery',
    { ...DEFAULT_DELIVERY_SETTINGS, ...oldSettings, ...current, openOrders, updatedAt: FieldValue.serverTimestamp() },
    true,
  );
  await w.flush();
  // The website's one-read catalog, so the static site can be built right after.
  if (opts.dryRun) {
    const c = await buildPublicCatalog(db);
    report.publicCatalog = { models: c.models.length, offers: c.offers.length };
  } else {
    report.publicCatalog = await publishPublicCatalog(db);
  }
  return report;
}
