/**
 * Pricing — the single source of truth for every price in the system.
 *
 * Rules (spec FR-009, Clarification Q3, data-model.md):
 *   unitPrice = thickness.priceCents + bodyColor.surchargeCents + accessoryColor.surchargeCents
 *
 * Offers (data-model.md → offers):
 *   - at most one offer per line; when several discounts apply the largest wins
 *   - percent discounts are capped at 90%
 *   - a discount never makes a unit cost less than zero
 *   - bundles have a fixed price; color surcharges are added on top when `allowSurcharges`
 *
 * All money is integer cents. The website uses this to show prices instantly;
 * Cloud Functions use the same code to compute the price that is actually charged.
 */
import { DomainError } from './errors.js';

export interface ThicknessOption {
  id: string;
  label: string;
  valueMm: number;
  priceCents: number;
  isActive: boolean;
}

export interface ColorOption {
  id: string;
  name: string;
  hex: string;
  surchargeCents: number;
  isActive: boolean;
}

/** The subset of a model document that pricing needs. */
export interface PricedModel {
  id: string;
  name: string;
  thicknesses: ThicknessOption[];
  bodyColors: ColorOption[];
  accessoryColors: ColorOption[];
}

export interface OptionSelection {
  thicknessId: string;
  bodyColorId: string;
  accessoryColorId: string;
}

interface OfferBase {
  id: string;
  title: string;
  /** epoch milliseconds */
  startsAt: number;
  /** epoch milliseconds (exclusive) */
  endsAt: number;
  isActive: boolean;
}

export interface DiscountOffer extends OfferBase {
  kind: 'discount';
  modelIds: string[];
  discountType: 'percent' | 'amount';
  /** percent: 1..90; amount: cents per unit */
  value: number;
}

export interface BundleOffer extends OfferBase {
  kind: 'bundle';
  items: Array<{ modelId: string; quantity: number }>;
  bundlePriceCents: number;
  allowSurcharges: boolean;
}

export type Offer = DiscountOffer | BundleOffer;

export interface ModelCartLine extends OptionSelection {
  lineId: string;
  kind: 'model';
  modelId: string;
  quantity: number;
  note?: string;
}

export interface BundleSelection extends OptionSelection {
  modelId: string;
}

export interface BundleCartLine {
  lineId: string;
  kind: 'bundle';
  offerId: string;
  selections: BundleSelection[];
  quantity: number;
  note?: string;
}

export type CartLine = ModelCartLine | BundleCartLine;

export interface UnitPriceBreakdown {
  thicknessCents: number;
  bodySurchargeCents: number;
  accessorySurchargeCents: number;
}

export interface ResolvedOptions {
  thickness: ThicknessOption;
  bodyColor: ColorOption;
  accessoryColor: ColorOption;
}

export interface PricedBundleItem extends ResolvedOptions {
  modelId: string;
  modelName: string;
  quantity: number;
}

export interface PricedLine {
  lineId: string;
  kind: 'model' | 'bundle';
  quantity: number;
  /** price of ONE unit after offers (for bundles: one bundle) */
  unitPriceCents: number;
  /** regular price × quantity, before any offer */
  subtotalCents: number;
  discountCents: number;
  lineTotalCents: number;
  /** model lines only */
  breakdown?: UnitPriceBreakdown;
  /** model lines only */
  options?: ResolvedOptions & { modelId: string; modelName: string };
  /** bundle lines only */
  bundleItems?: PricedBundleItem[];
  offer?: { offerId: string; title: string; kind: Offer['kind'] };
}

export interface CartTotals {
  subtotalCents: number;
  discountCents: number;
  totalCents: number;
}

export const MAX_PERCENT_DISCOUNT = 90;

export function isOfferActive(offer: Offer, now: number): boolean {
  return offer.isActive && offer.startsAt <= now && now < offer.endsAt;
}

function findActive<T extends { id: string; isActive: boolean }>(list: T[], id: string): T {
  const found = list.find((o) => o.id === id);
  if (!found || !found.isActive) {
    throw new DomainError('OPTION_UNAVAILABLE', `option ${id} is unavailable`);
  }
  return found;
}

/** Resolves the chosen options on a model; throws OPTION_UNAVAILABLE for missing/inactive ones. */
export function resolveOptions(model: PricedModel, selection: OptionSelection): ResolvedOptions {
  return {
    thickness: findActive(model.thicknesses, selection.thicknessId),
    bodyColor: findActive(model.bodyColors, selection.bodyColorId),
    accessoryColor: findActive(model.accessoryColors, selection.accessoryColorId),
  };
}

export function computeUnitPrice(
  model: PricedModel,
  selection: OptionSelection,
): { unitPriceCents: number; breakdown: UnitPriceBreakdown; options: ResolvedOptions } {
  const options = resolveOptions(model, selection);
  const breakdown: UnitPriceBreakdown = {
    thicknessCents: options.thickness.priceCents,
    bodySurchargeCents: options.bodyColor.surchargeCents,
    accessorySurchargeCents: options.accessoryColor.surchargeCents,
  };
  return {
    unitPriceCents:
      breakdown.thicknessCents + breakdown.bodySurchargeCents + breakdown.accessorySurchargeCents,
    breakdown,
    options,
  };
}

/** Discount per unit for one discount offer, never more than the unit price. */
export function discountPerUnit(offer: DiscountOffer, unitPriceCents: number): number {
  const raw =
    offer.discountType === 'percent'
      ? Math.floor((unitPriceCents * Math.min(Math.max(offer.value, 0), MAX_PERCENT_DISCOUNT)) / 100)
      : Math.max(Math.floor(offer.value), 0);
  return Math.min(raw, unitPriceCents);
}

/** The best active discount offer for a model, or null. */
export function bestDiscount(
  modelId: string,
  unitPriceCents: number,
  offers: Offer[],
  now: number,
): { offer: DiscountOffer; perUnitCents: number } | null {
  let best: { offer: DiscountOffer; perUnitCents: number } | null = null;
  for (const offer of offers) {
    if (offer.kind !== 'discount' || !isOfferActive(offer, now)) continue;
    if (!offer.modelIds.includes(modelId)) continue;
    const perUnitCents = discountPerUnit(offer, unitPriceCents);
    if (perUnitCents > 0 && (!best || perUnitCents > best.perUnitCents)) {
      best = { offer, perUnitCents };
    }
  }
  return best;
}

function getModel(models: Record<string, PricedModel>, id: string): PricedModel {
  const model = models[id];
  if (!model) throw new DomainError('NOT_FOUND', `model ${id} not found`);
  return model;
}

function priceModelLine(
  line: ModelCartLine,
  models: Record<string, PricedModel>,
  offers: Offer[],
  now: number,
): PricedLine {
  const model = getModel(models, line.modelId);
  const { unitPriceCents: regularUnit, breakdown, options } = computeUnitPrice(model, line);
  const discount = bestDiscount(model.id, regularUnit, offers, now);
  const perUnit = discount?.perUnitCents ?? 0;
  const subtotalCents = regularUnit * line.quantity;
  const discountCents = perUnit * line.quantity;
  return {
    lineId: line.lineId,
    kind: 'model',
    quantity: line.quantity,
    unitPriceCents: regularUnit,
    subtotalCents,
    discountCents,
    lineTotalCents: subtotalCents - discountCents,
    breakdown,
    options: { ...options, modelId: model.id, modelName: model.name },
    ...(discount
      ? { offer: { offerId: discount.offer.id, title: discount.offer.title, kind: 'discount' as const } }
      : {}),
  };
}

function priceBundleLine(
  line: BundleCartLine,
  models: Record<string, PricedModel>,
  offers: Offer[],
  now: number,
): PricedLine {
  const offer = offers.find((o) => o.id === line.offerId);
  if (!offer || offer.kind !== 'bundle') {
    throw new DomainError('NOT_FOUND', `bundle ${line.offerId} not found`);
  }
  if (!isOfferActive(offer, now)) {
    throw new DomainError('OFFER_EXPIRED', `bundle ${offer.id} is not active`);
  }

  // Every bundle model must be selected exactly once, and nothing else.
  const selectedIds = line.selections.map((s) => s.modelId);
  const bundleIds = offer.items.map((i) => i.modelId);
  const sameSet =
    selectedIds.length === bundleIds.length &&
    new Set(selectedIds).size === selectedIds.length &&
    bundleIds.every((id) => selectedIds.includes(id));
  if (!sameSet) {
    throw new DomainError('INVALID_INPUT', 'bundle selections must cover each bundle model once');
  }

  let regularPerBundle = 0;
  let surchargesPerBundle = 0;
  const bundleItems: PricedBundleItem[] = offer.items.map((item) => {
    const selection = line.selections.find((s) => s.modelId === item.modelId)!;
    const model = getModel(models, item.modelId);
    const { unitPriceCents, breakdown, options } = computeUnitPrice(model, selection);
    regularPerBundle += unitPriceCents * item.quantity;
    surchargesPerBundle +=
      (breakdown.bodySurchargeCents + breakdown.accessorySurchargeCents) * item.quantity;
    return { ...options, modelId: model.id, modelName: model.name, quantity: item.quantity };
  });

  const unitPriceCents = offer.bundlePriceCents + (offer.allowSurcharges ? surchargesPerBundle : 0);
  const subtotalCents = regularPerBundle * line.quantity;
  const lineTotalCents = unitPriceCents * line.quantity;
  return {
    lineId: line.lineId,
    kind: 'bundle',
    quantity: line.quantity,
    unitPriceCents,
    subtotalCents,
    discountCents: Math.max(subtotalCents - lineTotalCents, 0),
    lineTotalCents,
    bundleItems,
    offer: { offerId: offer.id, title: offer.title, kind: 'bundle' },
  };
}

/**
 * Prices one cart line.
 * @throws DomainError NOT_FOUND | OPTION_UNAVAILABLE | OFFER_EXPIRED | INVALID_INPUT
 */
export function priceCartLine(args: {
  line: CartLine;
  models: Record<string, PricedModel>;
  offers: Offer[];
  now: number;
}): PricedLine {
  const { line, models, offers, now } = args;
  return line.kind === 'model'
    ? priceModelLine(line, models, offers, now)
    : priceBundleLine(line, models, offers, now);
}

export function computeCartTotals(lines: PricedLine[]): CartTotals {
  // A bundle priced above its parts has discount 0, so total is summed from line totals.
  const subtotalCents = lines.reduce((s, l) => s + l.subtotalCents, 0);
  const discountCents = lines.reduce((s, l) => s + l.discountCents, 0);
  const totalCents = lines.reduce((s, l) => s + l.lineTotalCents, 0);
  return { subtotalCents, discountCents, totalCents };
}

/** Lines are the same item when model + thickness + both colors match (spec Acceptance 1.7). */
export function sameModelLine(a: ModelCartLine, b: Omit<ModelCartLine, 'lineId' | 'quantity'>): boolean {
  return (
    a.modelId === b.modelId &&
    a.thicknessId === b.thicknessId &&
    a.bodyColorId === b.bodyColorId &&
    a.accessoryColorId === b.accessoryColorId
  );
}
