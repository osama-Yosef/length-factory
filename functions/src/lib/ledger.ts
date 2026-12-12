/**
 * T033 — The only code that changes a customer's balance (G2, FR-023).
 * Every movement writes an immutable `ledger` entry AND updates the totals on `users/{uid}`
 * in the same transaction. Invariant: balanceCents == Σ ledger.amountCents == charged − paid
 * (an `order_reversal` lowers `charged`; payments and negative adjustments raise `paid`).
 *
 * Firestore transactions need every read before the first write, so the caller reads the
 * customer with `readCustomer(tx, uid)` up front and passes the returned object here.
 * Several entries in one transaction keep working because the object is updated in place.
 */
import { FieldValue, type DocumentReference, type Transaction } from 'firebase-admin/firestore';

import { db } from './db.js';
import { appError } from './errors.js';

export type LedgerType = 'order_charge' | 'payment' | 'adjustment' | 'order_reversal';

export interface CustomerAccount {
  ref: DocumentReference;
  uid: string;
  name: string;
  phone: string;
  verified: boolean;
  balanceCents: number;
  totalChargedCents: number;
  totalPaidCents: number;
}

export async function readCustomer(tx: Transaction, uid: string): Promise<CustomerAccount> {
  const ref = db().doc(`users/${uid}`);
  const snap = await tx.get(ref);
  const d = snap.data();
  if (!snap.exists || !d || d.role !== 'customer') throw appError('NOT_FOUND');
  return {
    ref,
    uid,
    name: String(d.name ?? ''),
    phone: String(d.phone ?? ''),
    verified: d.verified === true,
    balanceCents: Number(d.balanceCents ?? 0),
    totalChargedCents: Number(d.totalChargedCents ?? 0),
    totalPaidCents: Number(d.totalPaidCents ?? 0),
  };
}

export interface LedgerEntryInput {
  type: LedgerType;
  /** + increases debt, − decreases it */
  amountCents: number;
  orderId?: string;
  reason?: string;
  note?: string;
  actor: { uid: string; name: string; role: string };
}

const SIGN_RULES: Record<LedgerType, (a: number) => boolean> = {
  order_charge: (a) => a > 0,
  payment: (a) => a < 0,
  order_reversal: (a) => a < 0,
  adjustment: (a) => a !== 0,
};

/** Writes the entry and updates the account. Returns the new entry id and balance. */
export function postLedgerEntry(
  tx: Transaction,
  account: CustomerAccount,
  entry: LedgerEntryInput,
): { entryId: string; balanceAfterCents: number } {
  if (!Number.isInteger(entry.amountCents) || !SIGN_RULES[entry.type](entry.amountCents)) {
    throw new Error(`ledger: invalid amount ${entry.amountCents} for ${entry.type}`);
  }
  if (entry.type === 'adjustment' && (!entry.reason || entry.reason.trim().length < 3)) {
    throw appError('INVALID_INPUT');
  }

  account.balanceCents += entry.amountCents;
  // A reversal undoes a charge (it is not money received), so it lowers the charged total.
  if (entry.type === 'order_reversal') account.totalChargedCents += entry.amountCents;
  else if (entry.amountCents > 0) account.totalChargedCents += entry.amountCents;
  else account.totalPaidCents += -entry.amountCents;

  const ref = db().collection('ledger').doc();
  tx.set(ref, {
    customerId: account.uid,
    type: entry.type,
    amountCents: entry.amountCents,
    ...(entry.orderId ? { orderId: entry.orderId } : {}),
    ...(entry.reason ? { reason: entry.reason } : {}),
    ...(entry.note ? { note: entry.note } : {}),
    actor: entry.actor,
    balanceAfterCents: account.balanceCents,
    createdAt: FieldValue.serverTimestamp(),
  });
  tx.update(account.ref, {
    balanceCents: account.balanceCents,
    totalChargedCents: account.totalChargedCents,
    totalPaidCents: account.totalPaidCents,
  });
  return { entryId: ref.id, balanceAfterCents: account.balanceCents };
}
