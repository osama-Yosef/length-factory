/**
 * T141 — Placing an order on the Spark plan: ONE batch from the browser.
 *   orders/{key}       status 'awaiting_approval', the choices + what the customer saw
 *   users/{uid}        pendingOrders + 1, lastOrderId = key (the rules link both docs)
 *   carts/{uid}        deleted
 * The order id IS the idempotency key: a retry after a network error writes the same
 * document id, which the rules refuse to create twice, and the retry then finds it.
 * Prices written here are only an estimate: the admin app prices the order from the
 * catalog when it approves it (an unverified customer may have at most 3 waiting).
 */
import type { CartLine, PricedLine } from '@lf/shared';

export const MAX_PENDING_UNVERIFIED = 3;

/** One order line: the choices (all the factory needs) plus what the page showed. */
export function orderLineFrom(line: CartLine, priced: PricedLine): Record<string, unknown> {
  const shown = {
    unitPriceCents: priced.unitPriceCents,
    subtotalCents: priced.subtotalCents,
    discountCents: priced.discountCents,
    lineTotalCents: priced.lineTotalCents,
    ...(priced.offer ? { offer: priced.offer } : {}),
  };
  const note = line.note?.trim() ? { note: line.note.trim().slice(0, 500) } : {};
  if (line.kind === 'bundle') {
    return {
      lineId: line.lineId,
      kind: 'bundle',
      offerId: line.offerId,
      selections: line.selections.map((s) => ({
        modelId: s.modelId,
        thicknessId: s.thicknessId,
        bodyColorId: s.bodyColorId,
        accessoryColorId: s.accessoryColorId,
      })),
      quantity: line.quantity,
      modelName: priced.offer?.title ?? '',
      bundleItems: (priced.bundleItems ?? []).map((i) => ({
        modelId: i.modelId,
        modelName: i.modelName,
        quantity: i.quantity,
        thickness: { label: i.thickness.label },
        bodyColor: { name: i.bodyColor.name, hex: i.bodyColor.hex },
        accessoryColor: { name: i.accessoryColor.name, hex: i.accessoryColor.hex },
      })),
      ...shown,
      ...note,
    };
  }
  const o = priced.options;
  return {
    lineId: line.lineId,
    kind: 'model',
    modelId: line.modelId,
    thicknessId: line.thicknessId,
    bodyColorId: line.bodyColorId,
    accessoryColorId: line.accessoryColorId,
    quantity: line.quantity,
    modelName: o?.modelName ?? '',
    ...(o
      ? {
          thickness: { label: o.thickness.label },
          bodyColor: { name: o.bodyColor.name, hex: o.bodyColor.hex },
          accessoryColor: { name: o.accessoryColor.name, hex: o.accessoryColor.hex },
        }
      : {}),
    ...shown,
    ...note,
  };
}

export interface OrderDraft {
  uid: string;
  name: string;
  phone: string;
  lines: Array<{ line: CartLine; priced: PricedLine }>;
  estimatedTotalCents: number;
  estimatedDays: number;
  customerNote?: string;
}

/** The order document (without `createdAt`, which is a server timestamp). */
export function orderDocFrom(d: OrderDraft): Record<string, unknown> {
  return {
    customerId: d.uid,
    customerName: d.name,
    customerPhone: d.phone,
    status: 'awaiting_approval',
    lines: d.lines.map((l) => orderLineFrom(l.line, l.priced)),
    estimatedTotalCents: Math.max(0, Math.round(d.estimatedTotalCents)),
    estimatedDays: Math.min(30, Math.max(1, Math.round(d.estimatedDays))),
    production: {},
    ...(d.customerNote?.trim() ? { customerNote: d.customerNote.trim().slice(0, 1000) } : {}),
  };
}

/** Why a customer cannot place another order right now, or `null`. */
export function blockedReason(p: { verified?: boolean; pendingOrders?: number }): string | null {
  if (!p.verified && (p.pendingOrders ?? 0) >= MAX_PENDING_UNVERIFIED) {
    return `عندك ${MAX_PENDING_UNVERIFIED} طلبات مستنية موافقة المصنع. أول ما المصنع يأكد واحد منهم تقدر تطلب تاني.`;
  }
  return null;
}
