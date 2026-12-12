import { describe, expect, it } from 'vitest';

import {
  DEFAULT_DELIVERY_SETTINGS,
  estimateDeliveryDays,
  estimateReadyDate,
  isOverCapacity,
} from '../src/index.js';

const s = DEFAULT_DELIVERY_SETTINGS;

describe('defaults', () => {
  it('match the spec: 3..8 days, +1 day per 5 open orders, Friday off, Cairo time', () => {
    expect(s).toEqual({
      baseDays: 3,
      maxDays: 8,
      ordersPerExtraDay: 5,
      weekendDays: [5],
      timezone: 'Africa/Cairo',
    });
  });
});

describe('estimateDeliveryDays = clamp(base + floor(open / perDay), base, max)', () => {
  it.each([
    [0, 3],
    [4, 3],
    [5, 4],
    [9, 4],
    [10, 5],
    [24, 7],
    [25, 8],
    [200, 8],
  ])('%i open orders → %i days', (open, days) => {
    expect(estimateDeliveryDays(open, s)).toBe(days);
  });

  it('never goes below baseDays for bad input', () => {
    expect(estimateDeliveryDays(-7, s)).toBe(3);
  });
});

describe('isOverCapacity', () => {
  it('is false while the formula still fits in maxDays', () => {
    expect(isOverCapacity(29, s)).toBe(false);
  });
  it('is true once the formula would need more than maxDays', () => {
    expect(isOverCapacity(30, s)).toBe(true);
  });
});

describe('estimateReadyDate (working days, Africa/Cairo, Friday off)', () => {
  it('Thursday + 3 working days skips Friday', () => {
    // 2026-12-10 is a Thursday.
    expect(estimateReadyDate(new Date('2026-12-10T10:00:00Z'), 3, s)).toBe('2026-12-14');
  });

  it('uses the Cairo calendar date, not the UTC one', () => {
    // 23:30 UTC on Wednesday is already Thursday 01:30 in Cairo (UTC+2 in December).
    // +1 working day from Thursday skips Friday → Saturday 12th.
    expect(estimateReadyDate(new Date('2026-12-09T23:30:00Z'), 1, s)).toBe('2026-12-12');
  });

  it('an order placed on Friday starts counting from Saturday', () => {
    expect(estimateReadyDate(new Date('2026-12-11T09:00:00Z'), 1, s)).toBe('2026-12-12');
  });

  it('crosses a month boundary', () => {
    expect(estimateReadyDate(new Date('2026-12-29T09:00:00Z'), 8, s)).toBe('2027-01-07');
  });
});
