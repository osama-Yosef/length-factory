/**
 * T065 — Catalog data for the public pages (server-only, Admin SDK).
 * Cached with tags so the admin app's changes appear within seconds:
 *   catalog · model:{slug} · offers · delivery  → POST /api/revalidate (triggers).
 * Only published models and active options ever leave the server.
 */
import 'server-only';

import type { ColorOption, DiscountOffer, Offer, ThicknessOption } from '@lf/shared';
import { Timestamp } from 'firebase-admin/firestore';
import { unstable_cache } from 'next/cache';

import { adminDb } from './firebase-admin';

const REVALIDATE_SECONDS = 3600;

export interface ImageRef {
  publicId: string;
  width: number;
  height: number;
  alt?: string;
}

/** A published model as the site shows it: plain JSON, inactive options removed. */
export interface CatalogModel {
  id: string;
  slug: string;
  name: string;
  type: string;
  description: string;
  baseImage: ImageRef;
  bodyMask: ImageRef;
  accessoryMask: ImageRef;
  gallery: ImageRef[];
  comboImages: Record<string, ImageRef>;
  thicknesses: ThicknessOption[];
  bodyColors: ColorOption[];
  accessoryColors: ColorOption[];
  sortOrder: number;
  /** cheapest thickness + cheapest colors, before offers */
  fromPriceCents: number;
}

const img = (v: unknown): ImageRef => {
  const r = (v ?? {}) as Partial<ImageRef>;
  return {
    publicId: String(r.publicId ?? ''),
    width: Number(r.width ?? 1200),
    height: Number(r.height ?? 900),
    ...(r.alt ? { alt: String(r.alt) } : {}),
  };
};

const active = <T extends { isActive: boolean }>(list: unknown): T[] =>
  (Array.isArray(list) ? (list as T[]) : []).filter((o) => o.isActive);

const minOf = (
  list: Array<{ priceCents?: number; surchargeCents?: number }>,
  key: 'priceCents' | 'surchargeCents',
) => (list.length ? Math.min(...list.map((o) => Number(o[key] ?? 0))) : 0);

function toCatalogModel(id: string, d: FirebaseFirestore.DocumentData): CatalogModel | null {
  const thicknesses = active<ThicknessOption>(d.thicknesses);
  const bodyColors = active<ColorOption>(d.bodyColors);
  const accessoryColors = active<ColorOption>(d.accessoryColors);
  // A model without a single orderable combination is not shown at all.
  if (!thicknesses.length || !bodyColors.length || !accessoryColors.length) return null;
  const comboImages: Record<string, ImageRef> = {};
  for (const [k, v] of Object.entries((d.comboImages ?? {}) as Record<string, unknown>))
    comboImages[k] = img(v);
  return {
    id,
    slug: String(d.slug),
    name: String(d.name),
    type: String(d.type ?? ''),
    description: String(d.description ?? ''),
    baseImage: img(d.baseImage),
    bodyMask: img(d.bodyMask),
    accessoryMask: img(d.accessoryMask),
    gallery: (Array.isArray(d.gallery) ? d.gallery : []).map(img),
    comboImages,
    thicknesses: thicknesses.sort((a, b) => a.valueMm - b.valueMm),
    bodyColors,
    accessoryColors,
    sortOrder: Number(d.sortOrder ?? 0),
    fromPriceCents:
      minOf(thicknesses, 'priceCents') +
      minOf(bodyColors, 'surchargeCents') +
      minOf(accessoryColors, 'surchargeCents'),
  };
}

const loadPublishedModels = unstable_cache(
  async (): Promise<CatalogModel[]> => {
    const snap = await adminDb().collection('models').where('status', '==', 'published').get();
    return snap.docs
      .map((doc) => toCatalogModel(doc.id, doc.data()))
      .filter((m): m is CatalogModel => m !== null)
      .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, 'ar'));
  },
  ['catalog:published-models'],
  { tags: ['catalog'], revalidate: REVALIDATE_SECONDS },
);

export async function getPublishedModels(
  filter: { type?: string; q?: string } = {},
): Promise<CatalogModel[]> {
  const all = await loadPublishedModels();
  const q = filter.q?.trim().toLowerCase();
  return all.filter(
    (m) => (!filter.type || m.type === filter.type) && (!q || m.name.toLowerCase().includes(q)),
  );
}

export async function getModelBySlug(slug: string): Promise<CatalogModel | null> {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) return null;
  return unstable_cache(
    async () => {
      const snap = await adminDb()
        .collection('models')
        .where('slug', '==', slug)
        .where('status', '==', 'published')
        .limit(1)
        .get();
      const doc = snap.docs[0];
      return doc ? toCatalogModel(doc.id, doc.data()) : null;
    },
    ['catalog:model', slug],
    { tags: ['catalog', `model:${slug}`], revalidate: REVALIDATE_SECONDS },
  )();
}

const toMillis = (v: unknown) => (v instanceof Timestamp ? v.toMillis() : Number(v));

/** Active offers, with dates as epoch ms (the shape @lf/shared pricing expects). */
export const getActiveOffers = unstable_cache(
  async (): Promise<Offer[]> => {
    const snap = await adminDb().collection('offers').where('isActive', '==', true).get();
    const now = Date.now();
    return snap.docs
      .map((doc) => {
        const d = doc.data();
        return {
          ...d,
          id: doc.id,
          startsAt: toMillis(d.startsAt),
          endsAt: toMillis(d.endsAt),
        } as Offer;
      })
      .filter((o) => o.endsAt > now)
      .map((o) => JSON.parse(JSON.stringify(o)) as Offer);
  },
  ['catalog:active-offers'],
  // Offers start and end by the clock, so this cache is short.
  { tags: ['offers'], revalidate: 300 },
);

/** The time a page is rendered at (offers are shown as of this moment; pages refresh every 5 min). */
export const renderTime = (): number => Date.now();

/** Offers that have already started (the cache also holds ones starting soon). */
export async function getLiveOffers(): Promise<Offer[]> {
  const now = Date.now();
  return (await getActiveOffers()).filter((o) => o.startsAt <= now && now < o.endsAt);
}

export const discountOffersFor = (offers: Offer[], modelId: string): DiscountOffer[] =>
  offers.filter((o): o is DiscountOffer => o.kind === 'discount' && o.modelIds.includes(modelId));

/** The public delivery estimate (publicConfig/delivery), in days. */
export const getDeliveryEstimateDays = unstable_cache(
  async (): Promise<number> => {
    const snap = await adminDb().doc('publicConfig/delivery').get();
    return Number(snap.data()?.estimatedDays ?? 3);
  },
  ['catalog:delivery'],
  { tags: ['delivery'], revalidate: 600 },
);
