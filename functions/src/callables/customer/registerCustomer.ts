/**
 * T059 — registerCustomer (contracts/callable-functions.md → Customer, FR-001..FR-003, FR-042).
 * Public (no sign-in) but behind App Check with replay protection, and 5 sign-ups per IP per hour.
 * Accounts are only created here: client sign-up is disabled in Identity Platform.
 */
import { createHash } from 'node:crypto';

import { isWeakPassword, RegisterInputSchema } from '@lf/shared';
import { getAuth } from 'firebase-admin/auth';
import { FieldValue } from 'firebase-admin/firestore';
import { logger } from 'firebase-functions';

import { logSecurityEvent } from '../../lib/audit.js';
import { secureCallable } from '../../lib/callable.js';
import { db } from '../../lib/db.js';
import { appError } from '../../lib/errors.js';

const HIBP_RANGE = 'https://api.pwnedpasswords.com/range/';

/**
 * Have I Been Pwned, k-anonymity: only the first 5 hex chars of SHA-1(password) leave the
 * server. If the service is down we allow the sign-up (and log it) rather than block customers.
 */
export async function isBreachedPassword(password: string): Promise<boolean> {
  const hash = createHash('sha1').update(password).digest('hex').toUpperCase();
  const prefix = hash.slice(0, 5);
  const suffix = hash.slice(5);
  try {
    const res = await fetch(`${HIBP_RANGE}${prefix}`, {
      headers: { 'Add-Padding': 'true', 'User-Agent': 'length-factory-register' },
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) throw new Error(`HIBP status ${res.status}`);
    const body = await res.text();
    return body.split(/\r?\n/).some((line) => {
      const [s, count] = line.split(':');
      return s === suffix && Number(count) > 0;
    });
  } catch (err) {
    logger.warn('hibp_unavailable', { err: String(err) });
    return false;
  }
}

export const registerCustomer = secureCallable(
  {
    name: 'registerCustomer',
    schema: RegisterInputSchema,
    role: null,
    rateLimit: { max: 5, windowSec: 3600, by: 'ip' },
    consumeAppCheckToken: true,
  },
  async (input, { ip, userAgent }) => {
    if (isWeakPassword(input.password, { email: input.email, name: input.name, phone: input.phone })) {
      throw appError('WEAK_PASSWORD');
    }
    if (await isBreachedPassword(input.password)) throw appError('BREACHED_PASSWORD');

    let uid: string;
    try {
      const user = await getAuth().createUser({
        email: input.email,
        password: input.password,
        displayName: input.name,
        emailVerified: false,
        disabled: false,
      });
      uid = user.uid;
    } catch (err) {
      const code = (err as { code?: string }).code ?? '';
      // One generic answer for "already used" and "invalid", so emails cannot be enumerated.
      if (code.startsWith('auth/email') || code === 'auth/invalid-email') throw appError('EMAIL_IN_USE_OR_INVALID');
      if (code === 'auth/invalid-password' || code === 'auth/weak-password') throw appError('WEAK_PASSWORD');
      throw err;
    }

    try {
      await db().doc(`users/${uid}`).create({
        name: input.name,
        phone: input.phone,
        email: input.email,
        role: 'customer',
        verified: false,
        isActive: true,
        balanceCents: 0,
        totalChargedCents: 0,
        totalPaidCents: 0,
        createdAt: FieldValue.serverTimestamp(),
      });
    } catch (err) {
      // Never leave an Auth account without its profile.
      await getAuth().deleteUser(uid).catch(() => undefined);
      throw err;
    }

    await logSecurityEvent('register', { actor: { uid, role: 'customer' }, targetUid: uid, ip, userAgent });
    return { ok: true as const };
  },
);
