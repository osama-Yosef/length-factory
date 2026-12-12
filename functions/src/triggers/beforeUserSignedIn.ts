/**
 * T106 — Identity Platform blocking function (FR-031, FR-049): a suspended account
 * cannot sign in even if its Auth record was re-enabled by mistake, and every
 * successful sign-in is logged as `login_success` (IP stored only as a salted hash).
 * Needs Identity Platform (docs/security-setup.md §2); the emulator runs it too.
 */
import { HttpsError, beforeUserSignedIn as onBeforeSignIn } from 'firebase-functions/v2/identity';

import { AUDIT_SALT, logSecurityEvent } from '../lib/audit.js';
import { db } from '../lib/db.js';
import { REGION } from '../lib/callable.js';

export interface SignInAttempt {
  uid: string;
  ip?: string;
  userAgent?: string;
}

export async function checkSignIn({ uid, ip, userAgent }: SignInAttempt): Promise<void> {
  const snap = await db().doc(`users/${uid}`).get();
  // No profile yet: registerCustomer is creating it right now. Let the sign-in through.
  if (snap.exists && snap.get('isActive') === false) {
    throw new HttpsError('permission-denied', 'ACCOUNT_SUSPENDED');
  }
  await logSecurityEvent('login_success', {
    ...(snap.exists ? { actor: { uid, role: String(snap.get('role') ?? '') } } : {}),
    targetUid: uid,
    ip,
    userAgent,
  });
}

export const beforeUserSignedIn = onBeforeSignIn({ region: REGION, secrets: [AUDIT_SALT] }, async (event) => {
  await checkSignIn({ uid: event.data!.uid, ip: event.ipAddress, userAgent: event.userAgent });
});
