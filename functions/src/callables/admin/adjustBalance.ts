/**
 * T105 — adjustBalance (FR-023, Acceptance 6.3): a correction to a customer's balance
 * in either direction, always with a written reason. It adds a ledger `adjustment`
 * entry (earlier entries are never edited or deleted) and is exactly-once per key.
 */
import { AdjustBalanceInputSchema } from '@lf/shared';

import { logSecurityEventTx } from '../../lib/audit.js';
import { actorOf } from '../../lib/auth.js';
import { secureCallable } from '../../lib/callable.js';
import { appError } from '../../lib/errors.js';
import { withIdempotency } from '../../lib/idempotency.js';
import { postLedgerEntry, readCustomer } from '../../lib/ledger.js';

export const adjustBalance = secureCallable(
  { name: 'adjustBalance', schema: AdjustBalanceInputSchema, role: 'admin', rateLimit: { max: 300, windowSec: 3600 } },
  async ({ customerId, amountCents, reason, idempotencyKey }, { caller, ip, userAgent }) => {
    const admin = caller!;
    const why = reason.trim();
    if (why.length < 3) throw appError('INVALID_INPUT', { field: 'reason' });
    return withIdempotency(admin.uid, idempotencyKey, async (tx) => {
      const customer = await readCustomer(tx, customerId);
      const { entryId, balanceAfterCents } = postLedgerEntry(tx, customer, {
        type: 'adjustment',
        amountCents,
        reason: why,
        actor: actorOf(admin),
      });
      logSecurityEventTx(tx, 'adjustment', {
        actor: { uid: admin.uid, role: admin.profile.role },
        targetUid: customer.uid,
        ip,
        userAgent,
        details: { amountCents, reason: why, entryId, balanceAfterCents },
      });
      return { entryId, balanceAfterCents };
    });
  },
);
