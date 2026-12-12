/**
 * T106 — Failed sign-ins → `login_failure` events (FR-049). Identity Platform writes
 * each request to Cloud Logging; a log sink with the filter in
 * docs/security-setup.md routes failed sign-ins to the Pub/Sub topic `auth-failure-logs`.
 * Only a salted hash of the IP is kept, never the IP or the email that was tried.
 */
import { logger } from 'firebase-functions';
import { onMessagePublished } from 'firebase-functions/v2/pubsub';

import { AUDIT_SALT, logSecurityEvent } from '../lib/audit.js';
import { REGION } from '../lib/callable.js';

export const AUTH_FAILURE_TOPIC = 'auth-failure-logs';

const SIGN_IN_METHODS = /SignInWithPassword|SignInWithIdp|SignInWithEmailLink|SignInWithCustomToken|VerifyPassword/;

export interface AuthFailure {
  ip?: string;
  userAgent?: string;
  method: string;
  code: string;
}

/** Picks a failed sign-in out of an Identity Platform log entry, or null. */
export function authFailureFromLog(entry: unknown): AuthFailure | null {
  if (!entry || typeof entry !== 'object') return null;
  const p = ((entry as Record<string, unknown>).jsonPayload ?? (entry as Record<string, unknown>).protoPayload) as
    | Record<string, unknown>
    | undefined;
  if (!p) return null;
  const method = String(p.methodName ?? '');
  const status = p.status as { code?: number; message?: string } | undefined;
  if (!SIGN_IN_METHODS.test(method) || !status || !status.code) return null;
  const meta = (p.requestMetadata ?? {}) as { callerIp?: string; callerSuppliedUserAgent?: string };
  return {
    ip: meta.callerIp,
    userAgent: meta.callerSuppliedUserAgent,
    method: method.split('.').pop() ?? method,
    code: String(status.message ?? status.code).slice(0, 80),
  };
}

export async function handleAuthFailureLog(entry: unknown): Promise<boolean> {
  const f = authFailureFromLog(entry);
  if (!f) return false;
  await logSecurityEvent('login_failure', {
    ip: f.ip,
    userAgent: f.userAgent,
    details: { method: f.method, code: f.code },
  });
  return true;
}

export const onAuthFailure = onMessagePublished(
  { topic: AUTH_FAILURE_TOPIC, region: REGION, secrets: [AUDIT_SALT] },
  async (event) => {
    let entry: unknown;
    try {
      entry = event.data.message.json;
    } catch {
      logger.warn('auth_failure_log_unparsable');
      return;
    }
    await handleAuthFailureLog(entry);
  },
);
