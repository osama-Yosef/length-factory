/**
 * T061 — approveOrder (FR-006, FR-029a): awaiting_approval → in_production.
 * Charges the customer, queues the order for the factory and marks the customer verified,
 * so their next orders go straight to production.
 */
import { canTransition, OrderIdInputSchema, type OrderStatus } from '@lf/shared';
import { FieldValue } from 'firebase-admin/firestore';

import { logSecurityEventTx } from '../../lib/audit.js';
import { actorOf } from '../../lib/auth.js';
import { secureCallable } from '../../lib/callable.js';
import { db } from '../../lib/db.js';
import { appError } from '../../lib/errors.js';
import { postLedgerEntry, readCustomer } from '../../lib/ledger.js';
import { readDeliveryEstimate, type OrderLineSnapshot } from '../../lib/orders.js';
import { adjustOpenOrders, createProductionOrder } from '../../lib/production.js';

export const approveOrder = secureCallable(
  { name: 'approveOrder', schema: OrderIdInputSchema, role: 'admin', rateLimit: { max: 300, windowSec: 3600 } },
  async ({ orderId }, { caller, ip, userAgent }) => {
    const admin = caller!;
    return db().runTransaction(async (tx) => {
      const orderRef = db().doc(`orders/${orderId}`);
      const snap = await tx.get(orderRef);
      const order = snap.data();
      if (!order) throw appError('NOT_FOUND');
      if (order.status !== 'awaiting_approval' || !canTransition(order.status as OrderStatus, 'in_production')) {
        throw appError('INVALID_TRANSITION');
      }
      const customer = await readCustomer(tx, String(order.customerId));
      // The estimate is recomputed: the queue may have grown since the order was placed.
      const delivery = await readDeliveryEstimate(tx);
      const wasVerified = customer.verified;

      tx.update(orderRef, {
        status: 'in_production',
        approvedAt: FieldValue.serverTimestamp(),
        approvedBy: { uid: admin.uid, name: admin.profile.name },
        estimatedDays: delivery.estimatedDays,
        estimatedReadyDate: delivery.readyAt,
      });
      postLedgerEntry(tx, customer, { type: 'order_charge', amountCents: Number(order.totalCents), orderId, actor: actorOf(admin) });
      createProductionOrder(tx, orderId, {
        orderNumber: String(order.orderNumber),
        customerName: String(order.customerName),
        lines: order.lines as OrderLineSnapshot[],
        ...(order.customerNote ? { customerNote: String(order.customerNote) } : {}),
      });
      adjustOpenOrders(tx, +1);

      const actor = { uid: admin.uid, role: admin.profile.role };
      logSecurityEventTx(tx, 'order_approved', { actor, targetUid: customer.uid, ip, userAgent, details: { orderId, totalCents: order.totalCents } });
      if (!wasVerified) {
        tx.update(customer.ref, { verified: true, verifiedAt: FieldValue.serverTimestamp() });
        logSecurityEventTx(tx, 'customer_verified', { actor, targetUid: customer.uid, ip, userAgent, details: { viaOrderId: orderId } });
      }
      return { orderId, status: 'in_production' as const, estimatedDays: delivery.estimatedDays, estimatedReadyDate: delivery.readyDate };
    });
  },
);
