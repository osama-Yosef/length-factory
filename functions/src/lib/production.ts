/**
 * T034 — The factory's price-free copy of an order (FR-037, data-model.md → productionOrders).
 * `buildProductionOrder` is an allow-list: only the fields below are copied, so a new
 * field on orders can never leak to workers by accident.
 */
import { FieldValue, type Transaction } from 'firebase-admin/firestore';

import { db } from './db.js';

interface Swatch {
  name: string;
  hex: string;
}

/** The parts of an order line the copy reads (see data-model.md → OrderLine). */
export interface OrderLineForProduction {
  kind: 'model' | 'bundle';
  modelName?: string;
  thickness?: { label: string };
  bodyColor?: Swatch;
  accessoryColor?: Swatch;
  quantity: number;
  note?: string;
  bundleItems?: Array<{
    modelName: string;
    thickness: { label: string };
    bodyColor: Swatch;
    accessoryColor: Swatch;
    quantity: number;
  }>;
}

export interface OrderForProduction {
  orderNumber: string;
  customerName: string;
  lines: OrderLineForProduction[];
  customerNote?: string;
}

export interface ProductionLine {
  modelName: string;
  thicknessLabel: string;
  bodyColor: Swatch;
  accessoryColor: Swatch;
  quantity: number;
  note?: string;
}

const swatch = (s: Swatch | undefined): Swatch => ({ name: String(s?.name ?? ''), hex: String(s?.hex ?? '') });

export function buildProductionLines(lines: OrderLineForProduction[]): ProductionLine[] {
  return lines.flatMap((line): ProductionLine[] => {
    const note = line.note ? { note: line.note } : {};
    if (line.kind === 'bundle') {
      // A bundle of quantity N contains N × each item's quantity.
      return (line.bundleItems ?? []).map((item) => ({
        modelName: String(item.modelName),
        thicknessLabel: String(item.thickness.label),
        bodyColor: swatch(item.bodyColor),
        accessoryColor: swatch(item.accessoryColor),
        quantity: item.quantity * line.quantity,
        ...note,
      }));
    }
    return [
      {
        modelName: String(line.modelName ?? ''),
        thicknessLabel: String(line.thickness?.label ?? ''),
        bodyColor: swatch(line.bodyColor),
        accessoryColor: swatch(line.accessoryColor),
        quantity: line.quantity,
        ...note,
      },
    ];
  });
}

/** Pure builder (unit-tested): server timestamps are added by `createProductionOrder`. */
export function buildProductionOrder(order: OrderForProduction) {
  return {
    orderNumber: String(order.orderNumber),
    customerName: String(order.customerName),
    lines: buildProductionLines(order.lines),
    ...(order.customerNote ? { customerNote: String(order.customerNote) } : {}),
    production: {},
    stage: 'cutting' as const,
  };
}

export function createProductionOrder(tx: Transaction, orderId: string, order: OrderForProduction): void {
  tx.set(db().doc(`productionOrders/${orderId}`), {
    ...buildProductionOrder(order),
    queuedAt: FieldValue.serverTimestamp(),
  });
}

export function removeProductionOrder(tx: Transaction, orderId: string): void {
  tx.delete(db().doc(`productionOrders/${orderId}`));
}

/**
 * Changes the open-orders counter. `overCapacity` and the public delivery estimate are
 * recomputed by the `onProductionStatsWrite` trigger, which keeps this write read-free
 * (safe to call after other writes in a transaction).
 */
export function adjustOpenOrders(tx: Transaction, delta: number): void {
  tx.set(
    db().doc('stats/production'),
    { openOrders: FieldValue.increment(delta), updatedAt: FieldValue.serverTimestamp() },
    { merge: true },
  );
}
