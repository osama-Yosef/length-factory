/**
 * Zod schemas for every document the client writes and every callable input
 * (contracts/callable-functions.md, data-model.md). All objects are strict:
 * unknown keys are rejected so clients cannot smuggle fields such as prices.
 */
import { z } from 'zod';

// ── Primitives ───────────────────────────────────────────────────────────────

/** Remove ASCII control characters (keep \n and \t) and trim — FR-047. */
export function cleanText(value: string): string {
  // eslint-disable-next-line no-control-regex
  return value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim();
}

/** Free text: cleaned first, then length-checked. */
export const text = (min: number, max: number) =>
  z
    .string()
    .max(max * 4) // guard before cleaning
    .transform(cleanText)
    .pipe(z.string().min(min).max(max));

export const IdSchema = z
  .string()
  .min(1)
  .max(128)
  .regex(/^[A-Za-z0-9_-]+$/);

export const UuidSchema = z.uuid();
export const CentsSchema = z.number().int().nonnegative().max(1_000_000_000);
export const PhoneSchema = z.string().regex(/^01[0125]\d{8}$/);
export const HexSchema = z.string().regex(/^#[0-9A-Fa-f]{6}$/);

// ── Catalog ──────────────────────────────────────────────────────────────────

export const ImageRefSchema = z.strictObject({
  publicId: z
    .string()
    .min(1)
    .max(255)
    .regex(/^[A-Za-z0-9_\-/]+$/),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
});

export const ThicknessOptionSchema = z.strictObject({
  id: IdSchema,
  label: text(1, 20),
  valueMm: z.number().positive().max(50),
  priceCents: z.number().int().positive().max(1_000_000_000),
  isActive: z.boolean(),
});

export const ColorOptionSchema = z.strictObject({
  id: IdSchema,
  name: text(1, 40),
  hex: HexSchema,
  surchargeCents: CentsSchema,
  isActive: z.boolean(),
});

export const MODEL_STATUSES = ['draft', 'published', 'hidden'] as const;

const uniqueIds = (items: Array<{ id: string }>) => new Set(items.map((i) => i.id)).size === items.length;

export const ModelDocSchema = z
  .strictObject({
    name: text(2, 80),
    nameLower: z.string().max(80).optional(),
    type: text(1, 40),
    description: text(0, 2000),
    slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).min(2).max(80),
    status: z.enum(MODEL_STATUSES),
    baseImage: ImageRefSchema,
    bodyMask: ImageRefSchema,
    accessoryMask: ImageRefSchema,
    gallery: z.array(ImageRefSchema).max(8),
    thicknesses: z.array(ThicknessOptionSchema).min(1).max(20),
    bodyColors: z.array(ColorOptionSchema).min(1).max(40),
    accessoryColors: z.array(ColorOptionSchema).min(1).max(40),
    comboImages: z.record(z.string().regex(/^[A-Za-z0-9_-]+__[A-Za-z0-9_-]+$/), ImageRefSchema),
    sortOrder: z.number().int(),
  })
  .superRefine((m, ctx) => {
    for (const key of ['thicknesses', 'bodyColors', 'accessoryColors'] as const) {
      if (!uniqueIds(m[key])) {
        ctx.addIssue({ code: 'custom', path: [key], message: 'duplicate option id' });
      }
    }
    for (const key of ['bodyMask', 'accessoryMask'] as const) {
      if (m[key].width !== m.baseImage.width || m[key].height !== m.baseImage.height) {
        ctx.addIssue({ code: 'custom', path: [key], message: 'mask size must match the base image' });
      }
    }
  });
export type ModelDoc = z.infer<typeof ModelDocSchema>;

// ── Offers ───────────────────────────────────────────────────────────────────

const offerCommon = {
  title: text(2, 80),
  image: ImageRefSchema.optional(),
  /** epoch ms */
  startsAt: z.number().int(),
  /** epoch ms */
  endsAt: z.number().int(),
  isActive: z.boolean(),
};

export const DiscountOfferSchema = z.strictObject({
  kind: z.literal('discount'),
  ...offerCommon,
  modelIds: z.array(IdSchema).min(1).max(100),
  discountType: z.enum(['percent', 'amount']),
  value: z.number().int().positive(),
});

export const BundleOfferSchema = z.strictObject({
  kind: z.literal('bundle'),
  ...offerCommon,
  items: z
    .array(z.strictObject({ modelId: IdSchema, quantity: z.number().int().min(1).max(99) }))
    .min(2)
    .max(10),
  bundlePriceCents: z.number().int().positive(),
  allowSurcharges: z.boolean(),
});

export const OfferDocSchema = z
  .discriminatedUnion('kind', [DiscountOfferSchema, BundleOfferSchema])
  .superRefine((o, ctx) => {
    if (o.startsAt >= o.endsAt) {
      ctx.addIssue({ code: 'custom', path: ['endsAt'], message: 'startsAt must be before endsAt' });
    }
    if (o.kind === 'discount' && o.discountType === 'percent' && o.value > 90) {
      ctx.addIssue({ code: 'custom', path: ['value'], message: 'percent must be 1..90' });
    }
    if (o.kind === 'bundle' && new Set(o.items.map((i) => i.modelId)).size !== o.items.length) {
      ctx.addIssue({ code: 'custom', path: ['items'], message: 'duplicate model in bundle' });
    }
  });

// ── Cart ─────────────────────────────────────────────────────────────────────

const SelectionShape = {
  thicknessId: IdSchema,
  bodyColorId: IdSchema,
  accessoryColorId: IdSchema,
};

export const ModelCartLineSchema = z.strictObject({
  lineId: IdSchema,
  kind: z.literal('model'),
  modelId: IdSchema,
  ...SelectionShape,
  quantity: z.number().int().min(1).max(999),
  note: text(0, 300).optional(),
});

export const BundleCartLineSchema = z.strictObject({
  lineId: IdSchema,
  kind: z.literal('bundle'),
  offerId: IdSchema,
  selections: z.array(z.strictObject({ modelId: IdSchema, ...SelectionShape })).min(1).max(10),
  quantity: z.number().int().min(1).max(99),
  note: text(0, 300).optional(),
});

export const CartLineSchema = z.discriminatedUnion('kind', [ModelCartLineSchema, BundleCartLineSchema]);

export const MAX_CART_LINES = 50;

export const CartDocSchema = z.strictObject({
  lines: z.array(CartLineSchema).max(MAX_CART_LINES),
  /** Firestore server timestamp; not validated here */
  updatedAt: z.unknown().optional(),
});
export type CartDoc = z.infer<typeof CartDocSchema>;

// ── Callable inputs (contracts/callable-functions.md) ───────────────────────

export const RegisterInputSchema = z.strictObject({
  name: text(2, 60),
  phone: PhoneSchema,
  email: z.string().trim().toLowerCase().pipe(z.email().max(254)),
  password: z.string().min(8).max(128),
});

export const PlaceOrderInputSchema = z.strictObject({
  idempotencyKey: UuidSchema,
  customerNote: text(0, 1000).optional(),
  expectedTotalCents: CentsSchema,
});

export const SignOutEverywhereInputSchema = z.strictObject({});

export const RecordPaymentInputSchema = z.strictObject({
  customerId: IdSchema,
  amountCents: z.number().int().positive().max(1_000_000_000),
  note: text(0, 300).optional(),
  idempotencyKey: UuidSchema,
});

export const AdjustBalanceInputSchema = z.strictObject({
  customerId: IdSchema,
  amountCents: z
    .number()
    .int()
    .min(-1_000_000_000)
    .max(1_000_000_000)
    .refine((v) => v !== 0, 'amount must not be zero'),
  reason: text(3, 300),
  idempotencyKey: UuidSchema,
});

export const OrderIdInputSchema = z.strictObject({ orderId: IdSchema });

export const OrderReasonInputSchema = z.strictObject({
  orderId: IdSchema,
  reason: text(3, 300),
});

export const SetCustomerVerifiedInputSchema = z.strictObject({
  customerId: IdSchema,
  verified: z.boolean(),
});

export const SetCustomerActiveInputSchema = z.strictObject({
  customerId: IdSchema,
  active: z.boolean(),
});

export const UPLOAD_PURPOSES = ['base', 'mask', 'combo', 'gallery', 'offer'] as const;

export const GetUploadSignatureInputSchema = z.strictObject({
  purpose: z.enum(UPLOAD_PURPOSES),
  modelId: IdSchema.optional(),
});

export const AdvanceProductionStepInputSchema = z.strictObject({
  orderId: IdSchema,
  step: z.enum(['cut', 'weld', 'paint']),
});

export const SetWorkerNoteInputSchema = z.strictObject({
  orderId: IdSchema,
  note: text(0, 500),
});
