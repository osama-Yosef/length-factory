/**
 * T080 — setWorkerNote: the worker's note on an order in production (≤ 500 chars).
 * Written to the factory copy and mirrored on the order so the admin sees it.
 */
import { SetWorkerNoteInputSchema } from '@lf/shared';
import { FieldValue } from 'firebase-admin/firestore';

import { secureCallable } from '../../lib/callable.js';
import { db } from '../../lib/db.js';
import { appError } from '../../lib/errors.js';

export const setWorkerNote = secureCallable(
  { name: 'setWorkerNote', schema: SetWorkerNoteInputSchema, role: ['worker', 'admin'], rateLimit: { max: 300, windowSec: 3600 } },
  async ({ orderId, note }) =>
    db().runTransaction(async (tx) => {
      const orderRef = db().doc(`orders/${orderId}`);
      const prodRef = db().doc(`productionOrders/${orderId}`);
      const [orderSnap, prodSnap] = await Promise.all([tx.get(orderRef), tx.get(prodRef)]);
      if (!orderSnap.exists) throw appError('NOT_FOUND');
      const value = note.trim() ? note.trim() : FieldValue.delete();
      tx.update(orderRef, { workerNote: value });
      if (prodSnap.exists) tx.update(prodRef, { workerNote: value, updatedAt: FieldValue.serverTimestamp() });
      return { orderId };
    }),
);
