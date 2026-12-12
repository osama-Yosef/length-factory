/**
 * T027 — The only way errors leave a callable (FR-048).
 * Every error is an HttpsError with a fixed `reason` (contracts/callable-functions.md) and a
 * generic Arabic message. Unknown errors are logged server-side and returned as INTERNAL
 * with no details: no stack traces, no internal messages.
 */
import { DomainError, ERROR_MESSAGES_AR, isErrorReason, type ErrorReason } from '@lf/shared';
import { HttpsError, type FunctionsErrorCode } from 'firebase-functions/https';
import { logger } from 'firebase-functions';

const CODES = {
  UNAUTHENTICATED: 'unauthenticated',
  FORBIDDEN: 'permission-denied',
  ACCOUNT_SUSPENDED: 'permission-denied',
  INVALID_INPUT: 'invalid-argument',
  RATE_LIMITED: 'resource-exhausted',
  NOT_FOUND: 'not-found',
  OPTION_UNAVAILABLE: 'failed-precondition',
  OFFER_EXPIRED: 'failed-precondition',
  PRICE_CHANGED: 'failed-precondition',
  INVALID_TRANSITION: 'failed-precondition',
  STEP_OUT_OF_ORDER: 'failed-precondition',
  UNDO_WINDOW_EXPIRED: 'failed-precondition',
  WEAK_PASSWORD: 'invalid-argument',
  BREACHED_PASSWORD: 'invalid-argument',
  EMAIL_IN_USE_OR_INVALID: 'invalid-argument',
} as const satisfies Record<ErrorReason, FunctionsErrorCode>;

export type Reason = ErrorReason;

/** `extra` is returned to the client too (e.g. the new totals with PRICE_CHANGED): never put secrets in it. */
export function appError(reason: Reason, extra: Record<string, unknown> = {}): HttpsError {
  return new HttpsError(CODES[reason], ERROR_MESSAGES_AR[reason], { ...extra, reason });
}

/** Converts anything thrown inside a callable into a safe HttpsError. */
export function toHttpsError(err: unknown, context: { fn: string; uid?: string }): HttpsError {
  if (err instanceof HttpsError) {
    const reason = (err.details as { reason?: string } | undefined)?.reason;
    if (isErrorReason(reason)) return err;
  }
  if (err instanceof DomainError && isErrorReason(err.reason)) {
    return appError(err.reason);
  }
  logger.error('callable_failed', {
    fn: context.fn,
    uid: context.uid,
    error: err instanceof Error ? { name: err.name, message: err.message, stack: err.stack } : String(err),
  });
  return new HttpsError('internal', ERROR_MESSAGES_AR.INTERNAL);
}
