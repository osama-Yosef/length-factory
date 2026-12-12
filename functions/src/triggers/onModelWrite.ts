/**
 * T098 — After the admin app writes a model (rules allow admins only):
 *  - every changed thickness price or colour surcharge is logged as ONE `price_change`
 *    event with old/new values (FR-046). Orders keep their own frozen prices (FR-018),
 *    so the change applies to new orders only.
 *  - the website refreshes the catalog and the model's page (old and new slug) so the
 *    change is visible in seconds (FR-012).
 */
import type { DocumentData } from 'firebase-admin/firestore';
import { onDocumentWrittenWithAuthContext } from 'firebase-functions/firestore';

import { logSecurityEvent } from '../lib/audit.js';
import { REGION } from '../lib/callable.js';
import { REVALIDATE_SECRET, revalidateSite } from '../lib/revalidate.js';

type Option = { id: string; label?: string; name?: string; priceCents?: number; surchargeCents?: number };
export type PriceChange = {
  kind: 'thickness' | 'bodyColor' | 'accessoryColor';
  id: string;
  label: string;
  oldCents: number;
  newCents: number;
};

const LISTS = [
  ['thickness', 'thicknesses', 'priceCents'],
  ['bodyColor', 'bodyColors', 'surchargeCents'],
  ['accessoryColor', 'accessoryColors', 'surchargeCents'],
] as const;

/** Price changes on options that exist before and after (new options are not changes). */
export function diffPrices(before: DocumentData | undefined, after: DocumentData | undefined): PriceChange[] {
  if (!before || !after) return [];
  const changes: PriceChange[] = [];
  for (const [kind, field, key] of LISTS) {
    const old = new Map(((before[field] ?? []) as Option[]).map((o) => [o.id, o]));
    for (const o of (after[field] ?? []) as Option[]) {
      const prev = old.get(o.id);
      if (!prev) continue;
      const oldCents = Number(prev[key] ?? 0);
      const newCents = Number(o[key] ?? 0);
      if (oldCents !== newCents) changes.push({ kind, id: o.id, label: String(o.label ?? o.name ?? o.id), oldCents, newCents });
    }
  }
  return changes;
}

export function revalidateTagsFor(before: DocumentData | undefined, after: DocumentData | undefined): string[] {
  const slugs = [before?.slug, after?.slug].filter((s): s is string => typeof s === 'string' && /^[A-Za-z0-9_-]+$/.test(s));
  return ['catalog', ...[...new Set(slugs)].map((s) => `model:${s}`)];
}

const withoutTimestamps = (d: DocumentData | undefined) => {
  if (!d) return d;
  const { updatedAt: _u, createdAt: _c, ...rest } = d;
  return rest;
};

export async function handleModelWrite(args: {
  modelId: string;
  before: DocumentData | undefined;
  after: DocumentData | undefined;
  actorUid?: string;
  revalidate?: (tags: string[]) => Promise<boolean>;
}): Promise<void> {
  const { modelId, before, after, actorUid, revalidate = revalidateSite } = args;
  if (JSON.stringify(withoutTimestamps(before)) === JSON.stringify(withoutTimestamps(after))) return;

  const changes = diffPrices(before, after);
  if (changes.length) {
    await logSecurityEvent('price_change', {
      ...(actorUid ? { actor: { uid: actorUid, role: 'admin' } } : {}),
      details: { modelId, modelName: String(after?.name ?? before?.name ?? ''), changes },
    });
  }
  await revalidate(revalidateTagsFor(before, after));
}

export const onModelWrite = onDocumentWrittenWithAuthContext(
  { document: 'models/{modelId}', region: REGION, secrets: [REVALIDATE_SECRET] },
  async (event) => {
    await handleModelWrite({
      modelId: event.params.modelId,
      before: event.data?.before.data(),
      after: event.data?.after.data(),
      ...(event.authType === 'system' || !event.authId ? {} : { actorUid: event.authId }),
    });
  },
);
