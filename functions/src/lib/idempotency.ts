/**
 * T031 — Exactly-once for money operations. The result is stored in
 * `idempotency/{uid}_{key}` inside the SAME transaction as the operation, so a retried
 * request (double click, flaky network) returns the first result instead of repeating it.
 */
import { Timestamp, type Transaction } from 'firebase-admin/firestore';

import { db } from './db.js';

const RETENTION_MS = 7 * 24 * 60 * 60 * 1000;

export async function withIdempotency<T extends Record<string, unknown>>(
  uid: string,
  key: string,
  fn: (tx: Transaction) => Promise<T>,
): Promise<T> {
  const ref = db().doc(`idempotency/${uid}_${key}`);
  return db().runTransaction(async (tx) => {
    // Read first: Firestore transactions need all reads before any write.
    const existing = await tx.get(ref);
    if (existing.exists) return (existing.data() as { result: T }).result;
    const result = await fn(tx);
    tx.set(ref, { result, createdAt: Timestamp.now(), expireAt: Timestamp.fromMillis(Date.now() + RETENTION_MS) });
    return result;
  });
}
