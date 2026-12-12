/**
 * T030 — Security events (data-model.md → securityEvents). Retained 365 days via TTL on
 * `expireAt`. IP addresses are never stored: only SHA-256(ip + AUDIT_SALT).
 */
import { createHash } from 'node:crypto';

import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { logger } from 'firebase-functions';
import { defineSecret } from 'firebase-functions/params';

import { db } from './db.js';

export const AUDIT_SALT = defineSecret('AUDIT_SALT');

export type SecurityEventType =
  | 'register'
  | 'login_success'
  | 'login_failure'
  | 'password_reset_requested'
  | 'sign_out_everywhere'
  | 'balance_change'
  | 'payment_recorded'
  | 'adjustment'
  | 'price_change'
  | 'offer_change'
  | 'customer_suspended'
  | 'customer_reactivated'
  | 'customer_verified'
  | 'order_approved'
  | 'order_rejected'
  | 'order_cancelled'
  | 'rate_limited'
  | 'app_check_failed';

export interface SecurityEventInput {
  actor?: { uid: string; role: string };
  targetUid?: string;
  ip?: string;
  userAgent?: string;
  details?: Record<string, unknown>;
}

const RETENTION_MS = 365 * 24 * 60 * 60 * 1000;

function saltValue(): string | null {
  try {
    return AUDIT_SALT.value() || null;
  } catch {
    return null;
  }
}

export function hashIp(ip: string | undefined): string | undefined {
  const salt = saltValue();
  if (!ip || !salt) return undefined;
  return createHash('sha256').update(ip + salt).digest('hex');
}

export function eventDoc(type: SecurityEventType, e: SecurityEventInput) {
  const ipHash = hashIp(e.ip);
  return {
    type,
    ...(e.actor ? { actor: e.actor } : {}),
    ...(e.targetUid ? { targetUid: e.targetUid } : {}),
    ...(ipHash ? { ipHash } : {}),
    ...(e.userAgent ? { userAgent: e.userAgent.slice(0, 300) } : {}),
    details: e.details ?? {},
    createdAt: FieldValue.serverTimestamp(),
    expireAt: Timestamp.fromMillis(Date.now() + RETENTION_MS),
  };
}

/** Fire-and-forget safe: audit failures are logged, never surfaced to the caller. */
export async function logSecurityEvent(type: SecurityEventType, e: SecurityEventInput = {}): Promise<void> {
  try {
    await db().collection('securityEvents').add(eventDoc(type, e));
  } catch (err) {
    logger.error('audit_write_failed', { type, err: String(err) });
  }
}

/** Same, inside an existing transaction (money events must be atomic with the change). */
export function logSecurityEventTx(
  tx: FirebaseFirestore.Transaction,
  type: SecurityEventType,
  e: SecurityEventInput = {},
): void {
  tx.set(db().collection('securityEvents').doc(), eventDoc(type, e));
}
