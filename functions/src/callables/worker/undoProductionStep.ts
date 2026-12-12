/**
 * T080 — undoProductionStep (FR-039): the last recorded step only, within 5 minutes,
 * by the worker who recorded it or an admin. Undoing paint puts the order back in
 * production and in the factory queue (same place, same lines, no prices).
 */
import {
  OrderIdInputSchema,
  productionStage,
  STEP_BY_FIELD,
  STEP_FIELD,
  UNDO_WINDOW_MS,
  type ProductionProgress,
  type ProductionStep,
} from '@lf/shared';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';

import { secureCallable } from '../../lib/callable.js';
import { db } from '../../lib/db.js';
import { appError } from '../../lib/errors.js';
import { type OrderLineSnapshot } from '../../lib/orders.js';
import { adjustOpenOrders, buildProductionOrder } from '../../lib/production.js';

export const undoProductionStep = secureCallable(
  {
    name: 'undoProductionStep',
    schema: OrderIdInputSchema,
    role: ['worker', 'admin'],
    rateLimit: { max: 300, windowSec: 3600 },
  },
  async ({ orderId }, { caller }) => {
    const user = caller!;
    return db().runTransaction(async (tx) => {
      const orderRef = db().doc(`orders/${orderId}`);
      const prodRef = db().doc(`productionOrders/${orderId}`);
      const [orderSnap, prodSnap] = await Promise.all([tx.get(orderRef), tx.get(prodRef)]);
      const order = orderSnap.data();
      if (!order) throw appError('NOT_FOUND');

      const last = order.lastStep as { step: ProductionStep; at: Timestamp; by: { uid: string } } | undefined;
      if (!last) throw appError('INVALID_TRANSITION');
      if (last.by.uid !== user.uid && user.profile.role !== 'admin') throw appError('FORBIDDEN');
      if (Date.now() - last.at.toMillis() > UNDO_WINDOW_MS) throw appError('UNDO_WINDOW_EXPIRED');

      const expected = last.step === 'paint' ? 'ready' : 'in_production';
      if (order.status !== expected) throw appError('INVALID_TRANSITION');

      const production = { ...(order.production as Record<string, unknown>) };
      delete production[STEP_FIELD[last.step]];
      delete production[STEP_BY_FIELD[last.step]];
      const stage = productionStage(production as ProductionProgress);

      if (last.step === 'paint') {
        tx.update(orderRef, {
          production,
          status: 'in_production',
          readyAt: FieldValue.delete(),
          lastStep: FieldValue.delete(),
          productionQueuedAt: FieldValue.delete(),
        });
        tx.set(prodRef, {
          ...buildProductionOrder({
            orderNumber: String(order.orderNumber),
            customerName: String(order.customerName),
            lines: order.lines as OrderLineSnapshot[],
            ...(order.customerNote ? { customerNote: String(order.customerNote) } : {}),
          }),
          ...(order.workerNote ? { workerNote: String(order.workerNote) } : {}),
          production,
          stage,
          queuedAt: order.productionQueuedAt ?? FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        });
        adjustOpenOrders(tx, +1);
        return { orderId, stage };
      }

      tx.update(orderRef, { production, lastStep: FieldValue.delete() });
      if (prodSnap.exists) {
        tx.update(prodRef, { production, stage, lastStep: FieldValue.delete(), updatedAt: FieldValue.serverTimestamp() });
      }
      return { orderId, stage };
    });
  },
);
