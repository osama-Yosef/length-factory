/**
 * T110 — cancelOrder (FR-034, Acceptance 4.4): the admin cancels an order that is
 * awaiting approval, in production or ready, with a written reason.
 * Everything the order caused is undone in one transaction:
 *   - charged orders (in_production, ready): an `order_reversal` ledger entry gives the
 *     amount back (the original charge stays in the history);
 *   - in production: the factory copy is removed and one capacity slot is freed
 *     (a ready order already left the queue when its paint step was recorded).
 */
import { canTransition, CHARGED_STATUSES, OrderReasonInputSchema, type OrderStatus } from '@lf/shared';
import { FieldValue } from 'firebase-admin/firestore';

import { logSecurityEventTx } from '../../lib/audit.js';
import { actorOf } from '../../lib/auth.js';
import { secureCallable } from '../../lib/callable.js';
import { db } from '../../lib/db.js';
import { appError } from '../../lib/errors.js';
import { postLedgerEntry, readCustomer } from '../../lib/ledger.js';
import { adjustOpenOrders, removeProductionOrder } from '../../lib/production.js';

export const cancelOrder = secureCallable(
  { name: 'cancelOrder', schema: OrderReasonInputSchema, role: 'admin', rateLimit: { max: 300, windowSec: 3600 } },
  async ({ orderId, reason }, { caller, ip, userAgent }) => {
    const admin = caller!;
    const why = reason.trim();
    if (why.length < 3) throw appError('INVALID_INPUT', { field: 'reason' });
    return db().runTransaction(async (tx) => {
      // Every read before the first write.
      const orderRef = db().doc(`orders/${orderId}`);
      const order = (await tx.get(orderRef)).data();
      if (!order) throw appError('NOT_FOUND');
      const status = order.status as OrderStatus;
      if (!canTransition(status, 'cancelled')) throw appError('INVALID_TRANSITION');
      const charged = CHARGED_STATUSES.includes(status);
      const customer = charged ? await readCustomer(tx, String(order.customerId)) : null;
      const prodRef = db().doc(`productionOrders/${orderId}`);
      const inQueue = status === 'in_production' && (await tx.get(prodRef)).exists;

      tx.update(orderRef, {
        status: 'cancelled',
        cancelReason: why,
        cancelledAt: FieldValue.serverTimestamp(),
        cancelledBy: { uid: admin.uid, name: admin.profile.name },
        cancelledFrom: status,
      });
      let reversedCents = 0;
      if (customer) {
        reversedCents = Number(order.totalCents);
        postLedgerEntry(tx, customer, {
          type: 'order_reversal',
          amountCents: -reversedCents,
          orderId,
          reason: why,
          actor: actorOf(admin),
        });
      }
      if (inQueue) removeProductionOrder(tx, orderId);
      if (status === 'in_production') adjustOpenOrders(tx, -1);

      logSecurityEventTx(tx, 'order_cancelled', {
        actor: { uid: admin.uid, role: admin.profile.role },
        targetUid: String(order.customerId),
        ip,
        userAgent,
        details: { orderId, from: status, reversedCents, reason: why },
      });
      return { orderId, status: 'cancelled' as const, reversedCents };
    });
  },
);
