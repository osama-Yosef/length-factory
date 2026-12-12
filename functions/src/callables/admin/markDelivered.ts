/** T110 — markDelivered (Acceptance 4.5): ready → delivered. The charge stays as it is. */
import { canTransition, OrderIdInputSchema, type OrderStatus } from '@lf/shared';
import { FieldValue } from 'firebase-admin/firestore';

import { secureCallable } from '../../lib/callable.js';
import { db } from '../../lib/db.js';
import { appError } from '../../lib/errors.js';

export const markDelivered = secureCallable(
  { name: 'markDelivered', schema: OrderIdInputSchema, role: 'admin', rateLimit: { max: 600, windowSec: 3600 } },
  async ({ orderId }, { caller }) => {
    const admin = caller!;
    return db().runTransaction(async (tx) => {
      const orderRef = db().doc(`orders/${orderId}`);
      const order = (await tx.get(orderRef)).data();
      if (!order) throw appError('NOT_FOUND');
      const status = order.status as OrderStatus;
      if (status !== 'ready' || !canTransition(status, 'delivered')) throw appError('INVALID_TRANSITION');
      tx.update(orderRef, {
        status: 'delivered',
        deliveredAt: FieldValue.serverTimestamp(),
        deliveredBy: { uid: admin.uid, name: admin.profile.name },
      });
      return { orderId, status: 'delivered' as const };
    });
  },
);
