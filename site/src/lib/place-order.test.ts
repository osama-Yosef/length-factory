import type { PricedLine } from '@lf/shared';
import { describe, expect, it } from 'vitest';

import { blockedReason, orderDocFrom } from './place-order';

const priced: PricedLine = {
  lineId: 'l1',
  kind: 'model',
  quantity: 2,
  unitPriceCents: 46500,
  subtotalCents: 93000,
  discountCents: 0,
  lineTotalCents: 93000,
  options: {
    modelId: 'm1',
    modelName: 'طوله ساقط',
    thickness: { id: 't10', label: '1 مم', valueMm: 1, priceCents: 45000, isActive: true },
    bodyColor: { id: 'b1', name: 'دهبي', hex: '#C9A227', surchargeCents: 1500, isActive: true },
    accessoryColor: { id: 'a1', name: 'فضي', hex: '#C0C0C0', surchargeCents: 0, isActive: true },
  },
};

describe('orderDocFrom', () => {
  it('writes choices + what was shown, as awaiting approval, with an estimate only', () => {
    const doc = orderDocFrom({
      uid: 'u1',
      name: 'بوب',
      phone: '01000000004',
      lines: [
        {
          line: {
            lineId: 'l1',
            kind: 'model',
            modelId: 'm1',
            thicknessId: 't10',
            bodyColorId: 'b1',
            accessoryColorId: 'a1',
            quantity: 2,
            note: '  بدون شعار ',
          },
          priced,
        },
      ],
      estimatedTotalCents: 93000,
      estimatedDays: 4,
      customerNote: '   ',
    });
    expect(doc).toMatchObject({ status: 'awaiting_approval', estimatedTotalCents: 93000, production: {} });
    expect(doc).not.toHaveProperty('totalCents');
    expect(doc).not.toHaveProperty('orderNumber');
    expect(doc).not.toHaveProperty('customerNote');
    const line = (doc.lines as Array<Record<string, unknown>>)[0]!;
    expect(line).toMatchObject({ modelId: 'm1', thicknessId: 't10', quantity: 2, note: 'بدون شعار' });
    expect(line.bodyColor).toEqual({ name: 'دهبي', hex: '#C9A227' });
  });
});

describe('blockedReason', () => {
  it('stops a 4th waiting order for an unverified customer only', () => {
    expect(blockedReason({ verified: false, pendingOrders: 2 })).toBeNull();
    expect(blockedReason({ verified: false, pendingOrders: 3 })).toMatch(/3 طلبات/);
    expect(blockedReason({ verified: true, pendingOrders: 9 })).toBeNull();
  });
});
