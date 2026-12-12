/**
 * T035 — The production copy must never carry prices or customer identity (FR-037).
 */
import { describe, expect, it } from 'vitest';

import { buildProductionOrder } from '../../src/lib/production.js';

const black = { id: 'black', name: 'أسود', hex: '#111111', surchargeCents: 0 };
const gold = { id: 'gold', name: 'دهبي', hex: '#C9A227', surchargeCents: 1500 };

/** A full order document as placeOrder writes it (data-model.md → orders). */
const order = {
  orderNumber: 'LF-1001',
  customerId: 'uid-secret',
  customerName: 'محل أليس',
  customerPhone: '01000000003',
  subtotalCents: 200000,
  discountCents: 10000,
  totalCents: 190000,
  customerNote: 'سلّموا الصبح',
  idempotencyKey: 'x',
  status: 'in_production',
  lines: [
    {
      lineId: 'l1',
      kind: 'model' as const,
      modelId: 'm1',
      modelName: 'طوله ساقط',
      type: 'مكواة',
      thickness: { id: 't15', label: '1.5 مم', priceCents: 52000 },
      bodyColor: gold,
      accessoryColor: black,
      quantity: 2,
      unitPriceCents: 53500,
      discountCents: 0,
      lineTotalCents: 107000,
      imagePublicId: 'x',
      note: 'بدون لوجو',
    },
    {
      lineId: 'l2',
      kind: 'bundle' as const,
      quantity: 2,
      unitPriceCents: 130000,
      discountCents: 10000,
      lineTotalCents: 260000,
      offer: { offerId: 'b', title: 'باكدج', kind: 'bundle' },
      bundleItems: [
        { modelId: 'm1', modelName: 'طوله ساقط', thickness: { id: 't10', label: '1 مم', priceCents: 45000 }, bodyColor: black, accessoryColor: black, quantity: 2 },
        { modelId: 'm2', modelName: 'مدوّرة', thickness: { id: 't10', label: '1 مم', priceCents: 38000 }, bodyColor: gold, accessoryColor: black, quantity: 1 },
      ],
    },
  ],
};

const FORBIDDEN = ['unitPriceCents', 'lineTotalCents', 'totalCents', 'subtotalCents', 'discountCents', 'customerId', 'customerPhone', 'priceCents', 'surchargeCents', 'balanceCents'];

function allKeys(value: unknown, keys = new Set<string>()): Set<string> {
  if (Array.isArray(value)) value.forEach((v) => allKeys(v, keys));
  else if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      keys.add(k);
      allKeys(v, keys);
    }
  }
  return keys;
}

describe('buildProductionOrder', () => {
  const copy = buildProductionOrder(order);

  it('contains no price, balance or customer identity field at any depth', () => {
    const keys = allKeys(copy);
    for (const k of FORBIDDEN) expect(keys.has(k), `leaked ${k}`).toBe(false);
    expect(JSON.stringify(copy)).not.toContain('01000000003');
    expect(JSON.stringify(copy)).not.toContain('uid-secret');
  });

  it('keeps what the factory needs: name, colors, thickness, quantities, notes', () => {
    expect(copy.orderNumber).toBe('LF-1001');
    expect(copy.customerName).toBe('محل أليس');
    expect(copy.customerNote).toBe('سلّموا الصبح');
    expect(copy.stage).toBe('cutting');
    expect(copy.lines[0]).toEqual({
      modelName: 'طوله ساقط',
      thicknessLabel: '1.5 مم',
      bodyColor: { name: 'دهبي', hex: '#C9A227' },
      accessoryColor: { name: 'أسود', hex: '#111111' },
      quantity: 2,
      note: 'بدون لوجو',
    });
  });

  it('expands bundles into their lines, multiplying by the bundle quantity', () => {
    expect(copy.lines).toHaveLength(3);
    expect(copy.lines[1]).toMatchObject({ modelName: 'طوله ساقط', thicknessLabel: '1 مم', quantity: 4 });
    expect(copy.lines[2]).toMatchObject({ modelName: 'مدوّرة', quantity: 2 });
  });
});
