import { describe, expect, it } from 'vitest';

import {
  canAdvanceStep,
  canTransition,
  customerStatusLabel,
  nextProductionStep,
  ORDER_STATUSES,
  productionStage,
  type OrderStatus,
} from '../src/index.js';

describe('order status transitions', () => {
  const allowed: Array<[OrderStatus, OrderStatus]> = [
    ['awaiting_approval', 'in_production'],
    ['awaiting_approval', 'rejected'],
    ['awaiting_approval', 'cancelled'],
    ['in_production', 'ready'],
    ['in_production', 'cancelled'],
    ['ready', 'delivered'],
    ['ready', 'cancelled'],
    // undo of the paint step moves a ready order back into production
    ['ready', 'in_production'],
  ];

  for (const from of ORDER_STATUSES) {
    for (const to of ORDER_STATUSES) {
      const expected = allowed.some(([f, t]) => f === from && t === to);
      it(`${from} → ${to} is ${expected ? 'allowed' : 'rejected'}`, () => {
        expect(canTransition(from, to)).toBe(expected);
      });
    }
  }
});

describe('production steps run in order: cut → weld → paint', () => {
  it('starts with cut', () => {
    expect(nextProductionStep({})).toBe('cut');
    expect(canAdvanceStep({}, 'cut')).toBe(true);
    expect(canAdvanceStep({}, 'weld')).toBe(false);
    expect(canAdvanceStep({}, 'paint')).toBe(false);
  });

  it('weld needs cut, paint needs weld', () => {
    const cut = { cutAt: 1 };
    expect(nextProductionStep(cut)).toBe('weld');
    expect(canAdvanceStep(cut, 'weld')).toBe(true);
    expect(canAdvanceStep(cut, 'paint')).toBe(false);

    const welded = { cutAt: 1, weldedAt: 2 };
    expect(nextProductionStep(welded)).toBe('paint');
    expect(canAdvanceStep(welded, 'paint')).toBe(true);
  });

  it('a finished order has no next step and repeated steps are not advances', () => {
    const done = { cutAt: 1, weldedAt: 2, paintedAt: 3 };
    expect(nextProductionStep(done)).toBeNull();
    expect(canAdvanceStep(done, 'cut')).toBe(false);
  });

  it('maps production to a stage', () => {
    expect(productionStage({})).toBe('cutting');
    expect(productionStage({ cutAt: 1 })).toBe('welding');
    expect(productionStage({ cutAt: 1, weldedAt: 2 })).toBe('painting');
    expect(productionStage({ cutAt: 1, weldedAt: 2, paintedAt: 3 })).toBe('done');
  });
});

describe('customer labels (data-model.md "اللي بيظهر للعميل")', () => {
  it.each([
    [{ status: 'awaiting_approval', production: {} }, 'بانتظار موافقة المصنع'],
    [{ status: 'in_production', production: {} }, 'مستلم، في التقطيع'],
    [{ status: 'in_production', production: { cutAt: 1 } }, 'في اللحام'],
    [{ status: 'in_production', production: { cutAt: 1, weldedAt: 2 } }, 'في الرش'],
    [{ status: 'ready', production: { cutAt: 1, weldedAt: 2, paintedAt: 3 } }, 'جاهز للتسليم'],
    [{ status: 'delivered', production: {} }, 'اتسلم'],
    [{ status: 'rejected', production: {} }, 'مرفوض'],
    [{ status: 'cancelled', production: {} }, 'ملغي'],
  ] as const)('%o → %s', (order, label) => {
    expect(customerStatusLabel(order)).toBe(label);
  });
});
