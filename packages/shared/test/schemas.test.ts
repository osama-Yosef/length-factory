import { describe, expect, it } from 'vitest';

import {
  AdjustBalanceInputSchema,
  CartDocSchema,
  ColorOptionSchema,
  ModelDocSchema,
  PlaceOrderInputSchema,
  RegisterInputSchema,
} from '../src/index.js';

const modelLine = (over: Record<string, unknown> = {}) => ({
  lineId: 'l1',
  kind: 'model',
  modelId: 'm1',
  thicknessId: 't10',
  bodyColorId: 'b-black',
  accessoryColorId: 'a-silver',
  quantity: 1,
  ...over,
});

describe('CartDocSchema', () => {
  it('accepts a valid cart', () => {
    expect(CartDocSchema.safeParse({ lines: [modelLine()] }).success).toBe(true);
  });
  it('rejects more than 50 lines', () => {
    const lines = Array.from({ length: 51 }, (_, i) => modelLine({ lineId: `l${i}` }));
    expect(CartDocSchema.safeParse({ lines }).success).toBe(false);
  });
  it.each([0, 1000, 1.5])('rejects model quantity %s (allowed 1..999)', (quantity) => {
    expect(CartDocSchema.safeParse({ lines: [modelLine({ quantity })] }).success).toBe(false);
  });
  it('rejects bundle quantity above 99', () => {
    const bundle = {
      lineId: 'b1',
      kind: 'bundle',
      offerId: 'bundle-a',
      quantity: 100,
      selections: [{ modelId: 'm1', thicknessId: 't10', bodyColorId: 'b', accessoryColorId: 'a' }],
    };
    expect(CartDocSchema.safeParse({ lines: [bundle] }).success).toBe(false);
  });
  it('rejects a note longer than 300', () => {
    expect(CartDocSchema.safeParse({ lines: [modelLine({ note: 'x'.repeat(301) })] }).success).toBe(false);
  });
  it('rejects unknown keys (strict)', () => {
    expect(CartDocSchema.safeParse({ lines: [], priceCents: 1 }).success).toBe(false);
    expect(CartDocSchema.safeParse({ lines: [modelLine({ unitPriceCents: 1 })] }).success).toBe(false);
  });
});

describe('RegisterInputSchema', () => {
  const ok = { name: 'أحمد علي', phone: '01012345678', email: 'A@Example.com', password: 'S3cure-pass' };
  it('accepts valid input and lower-cases the email', () => {
    const r = RegisterInputSchema.safeParse(ok);
    expect(r.success).toBe(true);
    expect(r.success && r.data.email).toBe('a@example.com');
  });
  it.each(['0101234567', '01312345678', '+201012345678', '0101234567a'])('rejects phone %s', (phone) => {
    expect(RegisterInputSchema.safeParse({ ...ok, phone }).success).toBe(false);
  });
  it('rejects a password shorter than 8 or longer than 128', () => {
    expect(RegisterInputSchema.safeParse({ ...ok, password: '1234567' }).success).toBe(false);
    expect(RegisterInputSchema.safeParse({ ...ok, password: 'x'.repeat(129) }).success).toBe(false);
  });
  it('rejects a name outside 2..60 after trimming', () => {
    expect(RegisterInputSchema.safeParse({ ...ok, name: ' a ' }).success).toBe(false);
    expect(RegisterInputSchema.safeParse({ ...ok, name: 'x'.repeat(61) }).success).toBe(false);
  });
  it('strips control characters from the name', () => {
    const r = RegisterInputSchema.safeParse({ ...ok, name: 'أحمد\u0000\u0007 علي' });
    expect(r.success && r.data.name).toBe('أحمد علي');
  });
  it('rejects unknown keys (strict)', () => {
    expect(RegisterInputSchema.safeParse({ ...ok, role: 'admin' }).success).toBe(false);
  });
});

describe('PlaceOrderInputSchema', () => {
  const ok = { idempotencyKey: '3b241101-e2bb-4255-8caf-4136c566a962', expectedTotalCents: 1000 };
  it('accepts a valid input', () => {
    expect(PlaceOrderInputSchema.safeParse(ok).success).toBe(true);
  });
  it('rejects a customer note longer than 1000', () => {
    expect(PlaceOrderInputSchema.safeParse({ ...ok, customerNote: 'x'.repeat(1001) }).success).toBe(false);
  });
  it('rejects a non-uuid idempotency key', () => {
    expect(PlaceOrderInputSchema.safeParse({ ...ok, idempotencyKey: 'abc' }).success).toBe(false);
  });
});

describe('AdjustBalanceInputSchema', () => {
  const ok = {
    customerId: 'u1',
    amountCents: -500,
    reason: 'تصحيح',
    idempotencyKey: '3b241101-e2bb-4255-8caf-4136c566a962',
  };
  it('accepts a valid input', () => {
    expect(AdjustBalanceInputSchema.safeParse(ok).success).toBe(true);
  });
  it('requires a reason of 3..300 characters', () => {
    expect(AdjustBalanceInputSchema.safeParse({ ...ok, reason: 'ab' }).success).toBe(false);
    expect(AdjustBalanceInputSchema.safeParse({ ...ok, reason: 'x'.repeat(301) }).success).toBe(false);
  });
  it('rejects a zero amount', () => {
    expect(AdjustBalanceInputSchema.safeParse({ ...ok, amountCents: 0 }).success).toBe(false);
  });
});

describe('ColorOptionSchema / ModelDocSchema', () => {
  it('rejects a bad hex and a negative surcharge', () => {
    const c = { id: 'c1', name: 'أحمر', hex: '#B91C1C', surchargeCents: 0, isActive: true };
    expect(ColorOptionSchema.safeParse(c).success).toBe(true);
    expect(ColorOptionSchema.safeParse({ ...c, hex: 'red' }).success).toBe(false);
    expect(ColorOptionSchema.safeParse({ ...c, surchargeCents: -1 }).success).toBe(false);
  });

  const img = { publicId: 'length_factory/models/m1/base', width: 1200, height: 900 };
  const model = {
    name: 'طوله ساقط',
    type: 'مكواة بخار',
    description: '',
    slug: 'tolo-saqet',
    status: 'published',
    baseImage: img,
    bodyMask: { ...img, publicId: 'length_factory/models/m1/body' },
    accessoryMask: { ...img, publicId: 'length_factory/models/m1/acc' },
    gallery: [],
    thicknesses: [{ id: 't10', label: '1 مم', valueMm: 1, priceCents: 10000, isActive: true }],
    bodyColors: [{ id: 'b1', name: 'أسود', hex: '#111111', surchargeCents: 0, isActive: true }],
    accessoryColors: [{ id: 'a1', name: 'فضي', hex: '#C0C0C0', surchargeCents: 0, isActive: true }],
    comboImages: {},
    sortOrder: 0,
  };

  it('accepts a valid model', () => {
    expect(ModelDocSchema.safeParse(model).success).toBe(true);
  });
  it('requires at least one thickness and one color per part', () => {
    expect(ModelDocSchema.safeParse({ ...model, thicknesses: [] }).success).toBe(false);
    expect(ModelDocSchema.safeParse({ ...model, bodyColors: [] }).success).toBe(false);
    expect(ModelDocSchema.safeParse({ ...model, accessoryColors: [] }).success).toBe(false);
  });
  it('requires masks to match the base image size', () => {
    expect(
      ModelDocSchema.safeParse({ ...model, bodyMask: { ...model.bodyMask, width: 1000 } }).success,
    ).toBe(false);
  });
  it('requires unique option ids', () => {
    const dup = [model.thicknesses[0], { ...model.thicknesses[0], label: '2 مم' }];
    expect(ModelDocSchema.safeParse({ ...model, thicknesses: dup }).success).toBe(false);
  });
});
