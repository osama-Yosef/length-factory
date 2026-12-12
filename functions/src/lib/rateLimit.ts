/**
 * T029 — Fixed-window rate limit stored in `rateLimits/{sha256(key)}` (no client access).
 * Documents expire through TTL on `expireAt`.
 */
import { createHash } from 'node:crypto';

import { Timestamp } from 'firebase-admin/firestore';

import { logSecurityEvent, type SecurityEventInput } from './audit.js';
import { db } from './db.js';
import { appError } from './errors.js';

export interface RateLimitResult {
  allowed: boolean;
  count: number;
}

/** Counts one hit; returns allowed=false once `max` hits happened in the current window. */
export async function hit(key: string, max: number, windowSec: number, now = Date.now()): Promise<RateLimitResult> {
  const id = createHash('sha256').update(key).digest('hex');
  const ref = db().doc(`rateLimits/${id}`);
  const windowMs = windowSec * 1000;
  const windowStart = Math.floor(now / windowMs) * windowMs;

  return db().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const data = snap.data() as { windowStart: number; count: number } | undefined;
    const count = data && data.windowStart === windowStart ? data.count : 0;
    if (count >= max) return { allowed: false, count };
    tx.set(ref, {
      windowStart,
      count: count + 1,
      expireAt: Timestamp.fromMillis(windowStart + windowMs * 2),
    });
    return { allowed: true, count: count + 1 };
  });
}

/** Throws RATE_LIMITED (and records a `rate_limited` security event) when over the limit. */
export async function limit(
  key: string,
  max: number,
  windowSec: number,
  event: SecurityEventInput = {},
): Promise<void> {
  const res = await hit(key, max, windowSec);
  if (!res.allowed) {
    await logSecurityEvent('rate_limited', { ...event, details: { ...event.details, bucket: key.split(':')[0] } });
    throw appError('RATE_LIMITED');
  }
}
