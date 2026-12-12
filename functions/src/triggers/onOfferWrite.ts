/**
 * T117 — After the admin app writes an offer (rules allow admins only):
 *  - the offer is re-checked against the shared schema (dates in order, percent 1..90,
 *    2..10 distinct bundle models…). A broken offer is switched off instead of being
 *    shown, and the reason is kept on it for the app (`invalidReason`);
 *  - the change is logged as `offer_change`;
 *  - the website refreshes everything tagged `offers` (home, /offers, model pages).
 * Offers that start or end on their own are picked up by `expireOffers` (hourly).
 */
import { OfferDocSchema } from '@lf/shared';
import { FieldValue, type DocumentData } from 'firebase-admin/firestore';
import { onDocumentWrittenWithAuthContext } from 'firebase-functions/firestore';

import { logSecurityEvent } from '../lib/audit.js';
import { REGION } from '../lib/callable.js';
import { db } from '../lib/db.js';
import { toMillis } from '../lib/orders.js';
import { REVALIDATE_SECRET, revalidateSite } from '../lib/revalidate.js';

const BOOKKEEPING = ['createdAt', 'updatedAt', 'invalidReason'] as const;

const withoutBookkeeping = (d: DocumentData | undefined) => {
  if (!d) return d;
  const rest = { ...d };
  for (const k of BOOKKEEPING) delete rest[k];
  return rest;
};

/** null when valid, otherwise a short reason (first schema issue). */
export function offerProblem(d: DocumentData): string | null {
  const plain = withoutBookkeeping(d)!;
  const parsed = OfferDocSchema.safeParse({ ...plain, startsAt: toMillis(plain.startsAt), endsAt: toMillis(plain.endsAt) });
  if (parsed.success) return null;
  const issue = parsed.error.issues[0]!;
  return `${issue.path.join('.') || 'offer'}: ${issue.message}`.slice(0, 200);
}

export async function handleOfferWrite(args: {
  offerId: string;
  before: DocumentData | undefined;
  after: DocumentData | undefined;
  actorUid?: string;
  revalidate?: (tags: string[]) => Promise<boolean>;
}): Promise<{ disabled?: string }> {
  const { offerId, before, after, actorUid, revalidate = revalidateSite } = args;
  if (JSON.stringify(withoutBookkeeping(before)) === JSON.stringify(withoutBookkeeping(after))) return {};

  if (after) {
    const problem = offerProblem(after);
    if (problem && after.isActive === true) {
      // The update below triggers this function again, which logs and refreshes.
      await db().doc(`offers/${offerId}`).update({ isActive: false, invalidReason: problem, updatedAt: FieldValue.serverTimestamp() });
      return { disabled: problem };
    }
    if (!problem && after.invalidReason) {
      await db().doc(`offers/${offerId}`).update({ invalidReason: FieldValue.delete() });
    }
  }

  const doc = after ?? before!;
  await logSecurityEvent('offer_change', {
    ...(actorUid ? { actor: { uid: actorUid, role: 'admin' } } : {}),
    details: {
      offerId,
      action: !before ? 'created' : !after ? 'deleted' : 'updated',
      kind: String(doc.kind ?? ''),
      title: String(doc.title ?? ''),
      isActive: after?.isActive === true,
    },
  });
  await revalidate(['offers']);
  return {};
}

export const onOfferWrite = onDocumentWrittenWithAuthContext(
  { document: 'offers/{offerId}', region: REGION, secrets: [REVALIDATE_SECRET] },
  async (event) => {
    await handleOfferWrite({
      offerId: event.params.offerId,
      before: event.data?.before.data(),
      after: event.data?.after.data(),
      ...(event.authType === 'system' || !event.authId ? {} : { actorUid: event.authId }),
    });
  },
);
