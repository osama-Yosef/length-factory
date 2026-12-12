/** T105 — setCustomerVerified: the admin marks a customer as verified (or not). */
import { SetCustomerVerifiedInputSchema } from '@lf/shared';
import { FieldValue } from 'firebase-admin/firestore';

import { logSecurityEvent } from '../../lib/audit.js';
import { secureCallable } from '../../lib/callable.js';
import { requireCustomerRef } from '../../lib/customers.js';

export const setCustomerVerified = secureCallable(
  { name: 'setCustomerVerified', schema: SetCustomerVerifiedInputSchema, role: 'admin', rateLimit: { max: 120, windowSec: 3600 } },
  async ({ customerId, verified }, { caller, ip, userAgent }) => {
    const admin = caller!;
    const ref = await requireCustomerRef(customerId);
    await ref.update({ verified, updatedAt: FieldValue.serverTimestamp() });
    await logSecurityEvent('customer_verified', {
      actor: { uid: admin.uid, role: admin.profile.role },
      targetUid: customerId,
      ip,
      userAgent,
      details: { verified },
    });
    return { verified };
  },
);
