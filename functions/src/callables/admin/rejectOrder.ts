/**
 * T061 — rejectOrder (FR-006a): awaiting_approval → rejected, with a reason the customer sees.
 * Nothing was charged or queued for an order awaiting approval, so no money moves.
 */
import { canTransition, OrderReasonInputSchema, type OrderStatus } from '@lf/shared';
import { FieldValue } from 'firebase-admin/firestore';

import { logSecurityEventTx } from '../../lib/audit.js';
import { secureCallable } from '../../lib/callable.js';
import { db } from '../../lib/db.js';
import { appError } from '../../lib/errors.js';

export const rejectOrder = secureCallable(
  { name: 'rejectOrder', schema: OrderReasonInputSchema, role: 'admin', rateLimit: { max: 300, windowSec: 3600 } },
  async ({ orderId, reason }, { caller, ip, userAgent }) => {
    const admin = caller!;
    return db().runTransaction(async (tx) => {
      const orderRef = db().doc(`orders/${orderId}`);
      const order = (await tx.get(orderRef)).data();
      if (!order) throw appError('NOT_FOUND');
      if (order.status !== 'awaiting_approval' || !canTransition(order.status as OrderStatus, 'rejected')) {
        throw appError('INVALID_TRANSITION');
      }
      tx.update(orderRef, {
        status: 'rejected',
        rejectionReason: reason,
        rejectedAt: FieldValue.serverTimestamp(),
        rejectedBy: { uid: admin.uid, name: admin.profile.name },
      });
      logSecurityEventTx(tx, 'order_rejected', {
        actor: { uid: admin.uid, role: admin.profile.role },
        targetUid: String(order.customerId),
        ip,
        userAgent,
        details: { orderId },
      });
      return { orderId, status: 'rejected' as const };
    });
  },
);
