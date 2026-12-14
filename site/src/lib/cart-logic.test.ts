import type { CartLine } from '@lf/shared';
import { describe, expect, it } from 'vitest';

import {
  addBundleLine,
  addModelLine,
  CartFullError,
  changeModelLine,
  itemCount,
  mergeCarts,
  removeLine,
  sanitizeLines,
  updateLine,
} from './cart-logic';

let n = 0;
const id = () => `id${++n}`;
const gold = {
  modelId: 'tolo-saqet',
  thicknessId: 't15',
  bodyColorId: 'gold',
  accessoryColorId: 'copper',
  quantity: 2,
};

describe('addModelLine (Acceptance 1.7)', () => {
  it('adds quantities for the exact same combination', () => {
    const one = addModelLine([], gold, id);
    const two = addModelLine(one, { ...gold, quantity: 3 }, id);
    expect(two).toHaveLength(1);
    expect(two[0]!.quantity).toBe(5);
  });

  it('creates a new line when any option differs', () => {
    let lines = addModelLine([], gold, id);
    lines = addModelLine(lines, { ...gold, thicknessId: 't20' }, id);
    lines = addModelLine(lines, { ...gold, bodyColorId: 'black' }, id);
    lines = addModelLine(lines, { ...gold, accessoryColorId: 'silver' }, id);
    expect(lines).toHaveLength(4);
  });

  it('caps quantity at 999 and lines at 50', () => {
    expect(addModelLine([], { ...gold, quantity: 5000 }, id)[0]!.quantity).toBe(999);
    let lines: CartLine[] = [];
    for (let i = 0; i < 50; i++) lines = addModelLine(lines, { ...gold, thicknessId: `t${i}` }, id);
    expect(() => addModelLine(lines, { ...gold, thicknessId: 'new' }, id)).toThrow(CartFullError);
    // merging into an existing line still works when full
    expect(addModelLine(lines, { ...gold, thicknessId: 't0' }, id)[0]!.quantity).toBe(4);
  });
});

describe('editing', () => {
  it('updates quantity (1..999) and note, and removes lines', () => {
    const lines = addModelLine([], gold, () => 'a');
    expect(updateLine(lines, 'a', { quantity: 0 })[0]!.quantity).toBe(1);
    expect(updateLine(lines, 'a', { note: '  ' })[0]!.note).toBeUndefined();
    expect(updateLine(lines, 'a', { note: 'بدون شعار' })[0]!.note).toBe('بدون شعار');
    expect(removeLine(lines, 'a')).toEqual([]);
  });

  it('counts pieces', () => {
    const lines = addBundleLine(
      addModelLine([], gold, id),
      { offerId: 'b', selections: [], quantity: 3 },
      id,
    );
    expect(itemCount(lines)).toBe(5);
  });
});

describe('changeModelLine (edit from the cart)', () => {
  it('changes thickness and colours in place, keeping quantity, note and position', () => {
    let lines = addModelLine([], { ...gold, note: 'بدون شعار' }, () => 'a');
    lines = addModelLine(lines, { ...gold, thicknessId: 't20' }, () => 'b');
    const next = changeModelLine(lines, 'a', {
      thicknessId: 't10',
      bodyColorId: 'black',
      accessoryColorId: 'silver',
    });
    expect(next.map((l) => l.lineId)).toEqual(['a', 'b']);
    expect(next[0]).toMatchObject({
      thicknessId: 't10',
      bodyColorId: 'black',
      accessoryColorId: 'silver',
      quantity: 2,
      note: 'بدون شعار',
    });
  });

  it('merges with a line that already has the new choice (quantities add up)', () => {
    let lines = addModelLine([], { ...gold, note: 'أ' }, () => 'a');
    lines = addModelLine(
      lines,
      { ...gold, thicknessId: 't20', quantity: 998, note: 'ب' },
      () => 'b',
    );
    const next = changeModelLine(lines, 'b', {
      thicknessId: 't15',
      bodyColorId: 'gold',
      accessoryColorId: 'copper',
    });
    expect(next).toHaveLength(1);
    expect(next[0]).toMatchObject({ lineId: 'b', quantity: 999, note: 'ب / أ' });
  });

  it('ignores bundles and unknown lines', () => {
    const lines = addBundleLine([], { offerId: 'o', selections: [], quantity: 1 }, () => 'x');
    const opts = { thicknessId: 't', bodyColorId: 'b', accessoryColorId: 'a' };
    expect(changeModelLine(lines, 'x', opts)).toBe(lines);
    expect(changeModelLine(lines, 'nope', opts)).toBe(lines);
  });
});

describe('mergeCarts (guest → account, FR-014)', () => {
  it('adds guest quantities into matching account lines and appends the rest', () => {
    const account = addModelLine([], gold, () => 'acc');
    const guest = addModelLine(
      addModelLine([], { ...gold, quantity: 1 }, () => 'g1'),
      { ...gold, bodyColorId: 'red' },
      () => 'g2',
    );
    const merged = mergeCarts(account, guest);
    expect(merged.map((l) => [l.lineId, l.quantity])).toEqual([
      ['acc', 3],
      ['g2', 2],
    ]);
  });
});

describe('sanitizeLines', () => {
  it('drops anything that is not a valid cart line (e.g. smuggled prices)', () => {
    const valid = { lineId: 'x', kind: 'model', ...gold };
    expect(sanitizeLines([valid, { ...valid, unitPriceCents: 1 }, 'junk', null])).toEqual([valid]);
    expect(sanitizeLines('nope')).toEqual([]);
  });
});
