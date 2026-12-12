/**
 * T098 — Tells the website to refresh cached catalog pages (site/src/app/api/revalidate).
 * Never throws: a website that is down only delays the update until the pages' own
 * time-based refresh (1 hour), it must never fail the write that triggered it.
 */
import { logger } from 'firebase-functions';
import { defineSecret, defineString } from 'firebase-functions/params';

export const REVALIDATE_SECRET = defineSecret('REVALIDATE_SECRET');
/** e.g. https://length-factory.web.app (production) or http://127.0.0.1:3000 (emulators). */
export const SITE_URL = defineString('SITE_URL', { default: '' });

export async function revalidateSite(tags: string[]): Promise<boolean> {
  let base = '';
  let secret = '';
  try {
    base = SITE_URL.value().replace(/\/+$/, '');
    secret = REVALIDATE_SECRET.value();
  } catch {
    // params unavailable (unit tests)
  }
  if (!base || !secret) {
    logger.warn('revalidate_skipped', { reason: 'SITE_URL or REVALIDATE_SECRET not set', tags });
    return false;
  }
  try {
    const res = await fetch(`${base}/api/revalidate`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-revalidate-secret': secret },
      body: JSON.stringify({ tags }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) logger.error('revalidate_failed', { status: res.status, tags });
    return res.ok;
  } catch (err) {
    logger.error('revalidate_failed', { err: String(err), tags });
    return false;
  }
}
