/**
 * T105 — setCustomerActive (FR-031): suspend or reactivate a customer.
 * Suspending disables the Auth account (no new sign-in), revokes every refresh token
 * (signed-in devices drop at the next token check) and clears the session record.
 * Open orders, the balance and the ledger stay as they are.
 */
import { SetCustomerActiveInputSchema } from '@lf/shared';
import { getAuth } from 'firebase-admin/auth';
import { FieldValue } from 'firebase-admin/firestore';

import { logSecurityEvent } from '../../lib/audit.js';
import { secureCallable } from '../../lib/callable.js';
import { requireCustomerRef } from '../../lib/customers.js';
import { db } from '../../lib/db.js';

function isUserNotFound(err: unknown): boolean {
  return (err as { code?: string })?.code === 'auth/user-not-found';
}

export const setCustomerActive = secureCallable(
  { name: 'setCustomerActive', schema: SetCustomerActiveInputSchema, role: 'admin', rateLimit: { max: 120, windowSec: 3600 } },
  async ({ customerId, active }, { caller, ip, userAgent }) => {
    const admin = caller!;
    const ref = await requireCustomerRef(customerId);
    // Firestore first: the profile flag alone already blocks callables and sign-in.
    await ref.update({ isActive: active, updatedAt: FieldValue.serverTimestamp() });
    try {
      await getAuth().updateUser(customerId, { disabled: !active });
      if (!active) await getAuth().revokeRefreshTokens(customerId);
    } catch (err) {
      if (!isUserNotFound(err)) throw err;
    }
    if (!active) await db().doc(`sessions/${customerId}`).delete();
    await logSecurityEvent(active ? 'customer_reactivated' : 'customer_suspended', {
      actor: { uid: admin.uid, role: admin.profile.role },
      targetUid: customerId,
      ip,
      userAgent,
    });
    return { active };
  },
);
