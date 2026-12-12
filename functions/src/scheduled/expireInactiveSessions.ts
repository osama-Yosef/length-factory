/**
 * T091 — 30-day inactivity limit (FR-003). Every day at 03:00 Cairo time, sessions whose
 * `lastSeenAt` is older than 30 days get their refresh tokens revoked. The session doc
 * is deleted (the client may only write `lastSeenAt` on it), so the next login starts a
 * fresh 30 days. The website also signs out on load past 30 days (site/src/lib/session.tsx).
 */
import { getAuth } from 'firebase-admin/auth';
import { Timestamp } from 'firebase-admin/firestore';
import { logger } from 'firebase-functions';
import { onSchedule } from 'firebase-functions/scheduler';

import { REGION } from '../lib/callable.js';
import { db } from '../lib/db.js';

export const INACTIVITY_LIMIT_MS = 30 * 24 * 60 * 60 * 1000;

export async function expireInactiveSessionsNow(now: Date): Promise<{ revoked: number }> {
  const cutoff = Timestamp.fromMillis(now.getTime() - INACTIVITY_LIMIT_MS);
  let revoked = 0;
  // Paged: never loads every session at once.
  for (;;) {
    const page = await db().collection('sessions').where('lastSeenAt', '<', cutoff).limit(200).get();
    if (page.empty) break;
    for (const doc of page.docs) {
      try {
        await getAuth().revokeRefreshTokens(doc.id);
        revoked++;
      } catch (err) {
        // Deleted accounts have nothing to revoke; drop their session doc anyway.
        if ((err as { code?: string }).code !== 'auth/user-not-found') {
          logger.error('session_revoke_failed', { uid: doc.id, err: String(err) });
          continue;
        }
      }
      await doc.ref.delete();
    }
    if (page.size < 200) break;
  }
  return { revoked };
}

export const expireInactiveSessions = onSchedule(
  { schedule: 'every day 03:00', timeZone: 'Africa/Cairo', region: REGION },
  async () => {
    const { revoked } = await expireInactiveSessionsNow(new Date());
    logger.info('expired_inactive_sessions', { revoked });
  },
);
