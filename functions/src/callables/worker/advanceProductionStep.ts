/**
 * T079 — advanceProductionStep (FR-038): records cut → weld → paint in order.
 * Idempotent: a step already recorded returns the current stage and keeps the first worker
 * (two workers pressing at once → the first transaction wins). Paint makes the order
 * `ready`, removes it from the factory queue and frees one slot of capacity.
 */
import {
  AdvanceProductionStepInputSchema,
  canAdvanceStep,
  productionStage,
  STEP_BY_FIELD,
  STEP_FIELD,
  type ProductionProgress,
} from '@lf/shared';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';

import { secureCallable } from '../../lib/callable.js';
import { db } from '../../lib/db.js';
import { appError } from '../../lib/errors.js';
import { adjustOpenOrders, removeProductionOrder } from '../../lib/production.js';

export const advanceProductionStep = secureCallable(
  {
    name: 'advanceProductionStep',
    schema: AdvanceProductionStepInputSchema,
    role: ['worker', 'admin'],
    rateLimit: { max: 600, windowSec: 3600 },
  },
  async ({ orderId, step }, { caller }) => {
    const worker = caller!;
    return db().runTransaction(async (tx) => {
      const orderRef = db().doc(`orders/${orderId}`);
      const prodRef = db().doc(`productionOrders/${orderId}`);
      const [orderSnap, prodSnap] = await Promise.all([tx.get(orderRef), tx.get(prodRef)]);
      const order = orderSnap.data();
      if (!order) throw appError('NOT_FOUND');
      const progress = (order.production ?? {}) as ProductionProgress;

      // Already recorded (double press, two devices): report, change nothing.
      if (progress[STEP_FIELD[step]] != null) {
        return { orderId, stage: order.status === 'ready' ? ('ready' as const) : productionStage(progress) };
      }
      if (order.status !== 'in_production') throw appError('INVALID_TRANSITION');
      if (!canAdvanceStep(progress, step)) throw appError('STEP_OUT_OF_ORDER');

      const at = Timestamp.now();
      const by = { uid: worker.uid, name: worker.profile.name };
      const production = { ...progress, [STEP_FIELD[step]]: at, [STEP_BY_FIELD[step]]: by };
      const lastStep = { step, at, by };
      const stage = productionStage(production);

      if (step === 'paint') {
        tx.update(orderRef, {
          production,
          lastStep,
          status: 'ready',
          readyAt: at,
          // kept so undoing paint puts the order back in its place in the queue
          productionQueuedAt: prodSnap.data()?.queuedAt ?? order.approvedAt ?? order.createdAt ?? at,
        });
        if (prodSnap.exists) removeProductionOrder(tx, orderId);
        adjustOpenOrders(tx, -1);
        return { orderId, stage: 'ready' as const };
      }

      tx.update(orderRef, { production, lastStep });
      if (prodSnap.exists) tx.update(prodRef, { production, stage, lastStep, updatedAt: FieldValue.serverTimestamp() });
      return { orderId, stage };
    });
  },
);
