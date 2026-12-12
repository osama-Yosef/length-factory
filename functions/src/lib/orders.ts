/**
 * Order helpers shared by placeOrder and the admin order callables.
 * All `read*` functions only READ inside the transaction, so callers can do every read
 * first and every write after (a Firestore transaction rule).
 */
import {
  CartDocSchema,
  DEFAULT_DELIVERY_SETTINGS,
  estimateDeliveryDays,
  estimateReadyDate,
  type CartLine,
  type DeliverySettings,
  type Offer,
  type PricedLine,
  type PricedModel,
} from '@lf/shared';
import { Timestamp, type Transaction } from 'firebase-admin/firestore';

import { db } from './db.js';
import { appError } from './errors.js';

export interface CatalogModel extends PricedModel {
  type: string;
  status: string;
  baseImagePublicId: string;
  comboImages: Record<string, { publicId: string }>;
}

/** Reads and validates `carts/{uid}`. A cart that does not match the schema is never trusted. */
export async function readCart(tx: Transaction, uid: string): Promise<CartLine[]> {
  const snap = await tx.get(db().doc(`carts/${uid}`));
  const parsed = CartDocSchema.safeParse(snap.data() ?? { lines: [] });
  if (!parsed.success) throw appError('INVALID_INPUT');
  return parsed.data.lines as CartLine[];
}

export const toMillis = (v: unknown): number =>
  v instanceof Timestamp ? v.toMillis() : typeof v === 'number' ? v : Number.NaN;

function toOffer(id: string, d: FirebaseFirestore.DocumentData): Offer {
  return { ...d, id, startsAt: toMillis(d.startsAt), endsAt: toMillis(d.endsAt) } as Offer;
}

/**
 * Loads every model and offer the cart refers to. Missing or unpublished models are
 * OPTION_UNAVAILABLE (the cart is stale); inactive options are caught later by pricing.
 */
export async function readCatalogFor(
  tx: Transaction,
  lines: CartLine[],
): Promise<{ models: Record<string, CatalogModel>; offers: Offer[] }> {
  const modelIds = new Set<string>();
  const bundleIds = new Set<string>();
  for (const line of lines) {
    if (line.kind === 'model') modelIds.add(line.modelId);
    else {
      bundleIds.add(line.offerId);
      for (const s of line.selections) modelIds.add(s.modelId);
    }
  }

  const [modelSnaps, activeOffers, bundleSnaps] = await Promise.all([
    modelIds.size ? tx.getAll(...[...modelIds].map((id) => db().doc(`models/${id}`))) : Promise.resolve([]),
    tx.get(db().collection('offers').where('isActive', '==', true)),
    bundleIds.size ? tx.getAll(...[...bundleIds].map((id) => db().doc(`offers/${id}`))) : Promise.resolve([]),
  ]);

  const models: Record<string, CatalogModel> = {};
  for (const snap of modelSnaps) {
    const d = snap.data();
    if (!d || d.status !== 'published') throw appError('OPTION_UNAVAILABLE');
    models[snap.id] = {
      id: snap.id,
      name: String(d.name),
      type: String(d.type ?? ''),
      status: d.status,
      thicknesses: d.thicknesses ?? [],
      bodyColors: d.bodyColors ?? [],
      accessoryColors: d.accessoryColors ?? [],
      baseImagePublicId: String(d.baseImage?.publicId ?? ''),
      comboImages: d.comboImages ?? {},
    };
  }

  const offers = new Map<string, Offer>();
  for (const doc of activeOffers.docs) offers.set(doc.id, toOffer(doc.id, doc.data()));
  for (const snap of bundleSnaps) {
    const d = snap.data();
    // An inactive or deleted bundle in the cart: pricing reports OFFER_EXPIRED / NOT_FOUND.
    if (d && !offers.has(snap.id)) offers.set(snap.id, toOffer(snap.id, d));
  }
  return { models, offers: [...offers.values()] };
}

export interface DeliveryEstimate {
  estimatedDays: number;
  /** `YYYY-MM-DD` on the shop's calendar */
  readyDate: string;
  /** noon Cairo time of `readyDate`, stored on the order */
  readyAt: Timestamp;
}

export async function readDeliveryEstimate(tx: Transaction, now = new Date()): Promise<DeliveryEstimate> {
  const [settingsSnap, statsSnap] = await tx.getAll(db().doc('settings/delivery'), db().doc('stats/production'));
  const settings: DeliverySettings = { ...DEFAULT_DELIVERY_SETTINGS, ...(settingsSnap!.data() ?? {}) };
  const openOrders = Number(statsSnap!.data()?.openOrders ?? 0);
  const estimatedDays = estimateDeliveryDays(openOrders, settings);
  const readyDate = estimateReadyDate(now, estimatedDays, settings);
  return { estimatedDays, readyDate, readyAt: Timestamp.fromDate(new Date(`${readyDate}T10:00:00Z`)) };
}

const thicknessSnap = (t: { id: string; label: string; priceCents: number }) => ({ id: t.id, label: t.label, priceCents: t.priceCents });
const colorSnap = (c: { id: string; name: string; hex: string; surchargeCents: number }) => ({
  id: c.id,
  name: c.name,
  hex: c.hex,
  surchargeCents: c.surchargeCents,
});

/** The frozen OrderLine (data-model.md → OrderLine, FR-018). */
export function orderLineSnapshot(priced: PricedLine, cartLine: CartLine, models: Record<string, CatalogModel>) {
  const common = {
    lineId: priced.lineId,
    kind: priced.kind,
    quantity: priced.quantity,
    unitPriceCents: priced.unitPriceCents,
    subtotalCents: priced.subtotalCents,
    discountCents: priced.discountCents,
    lineTotalCents: priced.lineTotalCents,
    ...(priced.offer ? { offer: priced.offer } : {}),
    ...(cartLine.note ? { note: cartLine.note } : {}),
  };

  if (priced.kind === 'model' && priced.options) {
    const o = priced.options;
    const model = models[o.modelId]!;
    const combo = model.comboImages[`${o.bodyColor.id}__${o.accessoryColor.id}`]?.publicId;
    return {
      ...common,
      modelId: o.modelId,
      modelName: o.modelName,
      type: model.type,
      thickness: thicknessSnap(o.thickness),
      bodyColor: colorSnap(o.bodyColor),
      accessoryColor: colorSnap(o.accessoryColor),
      imagePublicId: combo ?? model.baseImagePublicId,
    };
  }

  const items = priced.bundleItems ?? [];
  return {
    ...common,
    modelName: priced.offer?.title ?? '',
    bundleItems: items.map((i) => ({
      modelId: i.modelId,
      modelName: i.modelName,
      thickness: thicknessSnap(i.thickness),
      bodyColor: colorSnap(i.bodyColor),
      accessoryColor: colorSnap(i.accessoryColor),
      quantity: i.quantity,
    })),
    imagePublicId: items[0] ? models[items[0].modelId]!.baseImagePublicId : '',
  };
}

export type OrderLineSnapshot = ReturnType<typeof orderLineSnapshot>;
