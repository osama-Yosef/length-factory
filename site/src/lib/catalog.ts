/**
 * T065 / T139 — Catalog data for the static pages (Spark plan, research R16).
 * Read at build time from ONE public document, `publicCatalog/current`, which the admin
 * app rewrites with every model or offer save. The browser refreshes prices live from the
 * same document (`live-catalog.ts`), so a rebuild is only needed for new pages and text.
 * Only published models and active options are in that document.
 */
import 'server-only';

import { DEFAULT_DELIVERY_SETTINGS, type Offer } from '@lf/shared';

import { catalogFromDoc, deliveryDaysFrom, type CatalogModel } from './catalog-shape';
import { readPublicDoc } from './firestore-rest';

export type { CatalogModel, ImageRef } from './catalog-shape';
export { discountOffersFor } from './catalog-shape';

/** The whole public catalog, read once per build. */
let snapshot: Promise<{ models: CatalogModel[]; offers: Offer[] }> | undefined;

function loadCatalog() {
  snapshot ??= readPublicDoc('publicCatalog/current')
    .then(catalogFromDoc)
    .catch((err: unknown) => {
      // A build must never publish an empty shop by accident.
      if (process.env.ALLOW_EMPTY_CATALOG === 'true') {
        console.warn('publicCatalog/current unavailable, building with an empty catalog:', err);
        return { models: [], offers: [] };
      }
      throw err;
    });
  return snapshot;
}

export async function getPublishedModels(
  filter: { type?: string; q?: string } = {},
): Promise<CatalogModel[]> {
  const all = (await loadCatalog()).models;
  const q = filter.q?.trim().toLowerCase();
  return all.filter(
    (m) => (!filter.type || m.type === filter.type) && (!q || m.name.toLowerCase().includes(q)),
  );
}

export async function getModelBySlug(slug: string): Promise<CatalogModel | null> {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) return null;
  return (await loadCatalog()).models.find((m) => m.slug === slug) ?? null;
}

/** Offers not yet ended, with dates as epoch ms (the shape @lf/shared pricing expects). */
export async function getActiveOffers(): Promise<Offer[]> {
  const now = Date.now();
  return (await loadCatalog()).offers.filter((o) => o.endsAt > now);
}

/** The time a page is built at; the browser moves offers in and out on time after that. */
export const renderTime = (): number => Date.now();

/** Offers that have already started. */
export async function getLiveOffers(): Promise<Offer[]> {
  const now = Date.now();
  return (await getActiveOffers()).filter((o) => o.startsAt <= now && now < o.endsAt);
}


export async function getDeliveryEstimateDays(): Promise<number> {
  try {
    return deliveryDaysFrom(await readPublicDoc('publicConfig/delivery'));
  } catch {
    return DEFAULT_DELIVERY_SETTINGS.baseDays;
  }
}
