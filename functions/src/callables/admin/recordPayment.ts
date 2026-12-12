/**
 * T090 — recordPayment (FR-023): the admin records money received from a customer.
 * One transaction: a negative `payment` ledger entry, the account totals and the audit
 * event. Exactly once per idempotency key (a double tap never records two payments).
 * Paying more than the debt is allowed and leaves a credit balance.
 */
import { RecordPaymentInputSchema } from '@lf/shared';

import { logSecurityEventTx } from '../../lib/audit.js';
import { actorOf } from '../../lib/auth.js';
import { secureCallable } from '../../lib/callable.js';
import { withIdempotency } from '../../lib/idempotency.js';
import { postLedgerEntry, readCustomer } from '../../lib/ledger.js';

export const recordPayment = secureCallable(
  { name: 'recordPayment', schema: RecordPaymentInputSchema, role: 'admin', rateLimit: { max: 300, windowSec: 3600 } },
  async ({ customerId, amountCents, note, idempotencyKey }, { caller, ip, userAgent }) => {
    const admin = caller!;
    return withIdempotency(admin.uid, idempotencyKey, async (tx) => {
      const customer = await readCustomer(tx, customerId);
      const trimmed = note?.trim();
      const { entryId, balanceAfterCents } = postLedgerEntry(tx, customer, {
        type: 'payment',
        amountCents: -amountCents,
        ...(trimmed ? { note: trimmed } : {}),
        actor: actorOf(admin),
      });
      logSecurityEventTx(tx, 'payment_recorded', {
        actor: { uid: admin.uid, role: admin.profile.role },
        targetUid: customer.uid,
        ip,
        userAgent,
        details: { amountCents, entryId, balanceAfterCents },
      });
      return { entryId, balanceAfterCents };
    });
  },
);
