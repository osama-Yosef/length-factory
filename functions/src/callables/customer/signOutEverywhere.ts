/**
 * T091 — signOutEverywhere (FR-004): revokes every refresh token of the caller, so all
 * their other devices are signed out at the next token refresh (≤ 1 hour, or at once on
 * pages that check the token). The current device signs out on the client right after.
 */
import { SignOutEverywhereInputSchema } from '@lf/shared';
import { getAuth } from 'firebase-admin/auth';

import { logSecurityEvent } from '../../lib/audit.js';
import { secureCallable } from '../../lib/callable.js';
import { db } from '../../lib/db.js';

export const signOutEverywhere = secureCallable(
  {
    name: 'signOutEverywhere',
    schema: SignOutEverywhereInputSchema,
    role: ['customer', 'worker', 'admin'],
    rateLimit: { max: 10, windowSec: 3600 },
  },
  async (_input, { caller, ip, userAgent }) => {
    const user = caller!;
    await getAuth().revokeRefreshTokens(user.uid);
    // A fresh login starts a fresh 30-day window.
    await db().doc(`sessions/${user.uid}`).delete();
    await logSecurityEvent('sign_out_everywhere', { actor: { uid: user.uid, role: user.profile.role }, ip, userAgent });
    return { ok: true as const };
  },
);
