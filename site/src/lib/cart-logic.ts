/**
 * T071 — Pure cart rules (unit-tested). The cart only stores choices, never prices.
 *  - Same model + thickness + body colour + accessory colour → quantities add up (Acc. 1.7).
 *  - Anything different → a new line.
 *  - At most 50 lines; quantities capped at 999 (bundles 99).
 */
import {
  CartLineSchema,
  MAX_CART_LINES,
  sameModelLine,
  type BundleCartLine,
  type CartLine,
  type ModelCartLine,
} from '@lf/shared';

export const MAX_MODEL_QTY = 999;
export const MAX_BUNDLE_QTY = 99;

export class CartFullError extends Error {
  constructor() {
    super(`السلة فيها ${MAX_CART_LINES} صنف، وده أقصى عدد. أكّد الطلب ده الأول أو امسح صنف.`);
    this.name = 'CartFullError';
  }
}

export type NewModelLine = Omit<ModelCartLine, 'lineId' | 'kind'>;
export type NewBundleLine = Omit<BundleCartLine, 'lineId' | 'kind'>;

const newId = () => crypto.randomUUID();

export function addModelLine(
  lines: CartLine[],
  item: NewModelLine,
  makeId: () => string = newId,
): CartLine[] {
  const index = lines.findIndex(
    (l) => l.kind === 'model' && sameModelLine(l, { ...item, kind: 'model' }),
  );
  if (index >= 0) {
    const existing = lines[index] as ModelCartLine;
    const merged: ModelCartLine = {
      ...existing,
      quantity: Math.min(MAX_MODEL_QTY, existing.quantity + item.quantity),
      ...(item.note && !existing.note ? { note: item.note } : {}),
    };
    return lines.map((l, i) => (i === index ? merged : l));
  }
  if (lines.length >= MAX_CART_LINES) throw new CartFullError();
  const { note, ...rest } = item;
  return [
    ...lines,
    {
      lineId: makeId(),
      kind: 'model',
      ...rest,
      quantity: Math.min(MAX_MODEL_QTY, item.quantity),
      ...(note ? { note } : {}),
    },
  ];
}

export function addBundleLine(
  lines: CartLine[],
  item: NewBundleLine,
  makeId: () => string = newId,
): CartLine[] {
  if (lines.length >= MAX_CART_LINES) throw new CartFullError();
  const { note, ...rest } = item;
  return [
    ...lines,
    {
      lineId: makeId(),
      kind: 'bundle',
      ...rest,
      quantity: Math.min(MAX_BUNDLE_QTY, item.quantity),
      ...(note ? { note } : {}),
    },
  ];
}

export function updateLine(
  lines: CartLine[],
  lineId: string,
  patch: { quantity?: number; note?: string },
): CartLine[] {
  return lines.map((l) => {
    if (l.lineId !== lineId) return l;
    const max = l.kind === 'bundle' ? MAX_BUNDLE_QTY : MAX_MODEL_QTY;
    const next = { ...l } as CartLine;
    if (patch.quantity !== undefined)
      next.quantity = Math.min(max, Math.max(1, Math.trunc(patch.quantity)));
    if (patch.note !== undefined) {
      const note = patch.note.slice(0, 300);
      if (note.trim()) next.note = note;
      else delete next.note;
    }
    return next;
  });
}

export type ModelLineOptions = Pick<
  ModelCartLine,
  'thicknessId' | 'bodyColorId' | 'accessoryColorId'
>;

/**
 * Changes the thickness or colours of a model line in place. If another line already has
 * the new combination, the two become one line (quantities add up, capped at 999) in the
 * edited line's place, so the cart never holds the same choice twice.
 */
export function changeModelLine(
  lines: CartLine[],
  lineId: string,
  options: ModelLineOptions,
): CartLine[] {
  const line = lines.find((l) => l.lineId === lineId);
  if (!line || line.kind !== 'model') return lines;
  const edited: ModelCartLine = { ...line, ...options };
  const twin = lines.find(
    (l) => l.lineId !== lineId && l.kind === 'model' && sameModelLine(l, edited),
  ) as ModelCartLine | undefined;
  if (!twin) return lines.map((l) => (l.lineId === lineId ? edited : l));
  const note = [edited.note, twin.note]
    .filter((n) => n?.trim())
    .join(' / ')
    .slice(0, 300);
  const merged: ModelCartLine = {
    ...edited,
    quantity: Math.min(MAX_MODEL_QTY, edited.quantity + twin.quantity),
  };
  if (note) merged.note = note;
  else delete merged.note;
  return lines
    .filter((l) => l.lineId !== twin.lineId)
    .map((l) => (l.lineId === lineId ? merged : l));
}

export const removeLine = (lines: CartLine[], lineId: string): CartLine[] =>
  lines.filter((l) => l.lineId !== lineId);

/** Guest cart merged into the account cart after sign-in (FR-014). */
export function mergeCarts(account: CartLine[], guest: CartLine[]): CartLine[] {
  let merged = account;
  for (const line of guest) {
    try {
      merged =
        line.kind === 'model'
          ? addModelLine(merged, line, () => line.lineId)
          : merged.some((l) => l.lineId === line.lineId)
            ? merged
            : addBundleLine(merged, line, () => line.lineId);
    } catch (err) {
      if (err instanceof CartFullError) break;
      throw err;
    }
  }
  return merged;
}

/** Keeps only lines that match the schema (anything else in storage is dropped). */
export function sanitizeLines(value: unknown): CartLine[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((l) => CartLineSchema.safeParse(l))
    .filter((r) => r.success)
    .map((r) => r.data as CartLine)
    .slice(0, MAX_CART_LINES);
}

export const itemCount = (lines: CartLine[]): number => lines.reduce((n, l) => n + l.quantity, 0);
