/**
 * T139 — The public catalog's shape, shared by the build (`catalog.ts`) and the browser
 * (`live-catalog.ts`). Both read the same `publicCatalog/current` document.
 */
import {
  DEFAULT_DELIVERY_SETTINGS,
  estimateDeliveryDays,
  type ColorOption,
  type DeliverySettings,
  type DiscountOffer,
  type Offer,
  type ThicknessOption,
} from '@lf/shared';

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

export function toCatalogModel(id: string, d: Record<string, unknown>): CatalogModel | null {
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
    gallery: (Array.isArray(d.gallery) ? (d.gallery as unknown[]) : []).map(img),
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

export function catalogFromDoc(d: Record<string, unknown> | null): { models: CatalogModel[]; offers: Offer[] } {
  const rawModels = Array.isArray(d?.models) ? (d.models as Array<Record<string, unknown>>) : [];
  const rawOffers = Array.isArray(d?.offers) ? (d.offers as Array<Record<string, unknown>>) : [];
  return {
    models: rawModels
      .map((m) => toCatalogModel(String(m.id), m))
      .filter((m): m is CatalogModel => m !== null)
      .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, 'ar')),
    offers: rawOffers.map(
      (o) => ({ ...o, startsAt: Number(o.startsAt), endsAt: Number(o.endsAt) }) as unknown as Offer,
    ),
  };
}

/** Delivery days from `publicConfig/delivery` (queue size + the owner's settings). */
export function deliveryDaysFrom(d: Record<string, unknown> | null): number {
  const s: DeliverySettings = { ...DEFAULT_DELIVERY_SETTINGS };
  for (const k of ['baseDays', 'maxDays', 'ordersPerExtraDay'] as const) {
    if (typeof d?.[k] === 'number') s[k] = d[k] as number;
  }
  return estimateDeliveryDays(Number(d?.openOrders ?? 0), s);
}


export const discountOffersFor = (offers: Offer[], modelId: string): DiscountOffer[] =>
  offers.filter((o): o is DiscountOffer => o.kind === 'discount' && o.modelIds.includes(modelId));
