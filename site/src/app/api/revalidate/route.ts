/**
 * T050 — On-demand catalog refresh. Cloud Functions POST here after the admin changes
 * models, offers or prices: { "tags": ["catalog", "model:m1"] } with header
 * x-revalidate-secret. The secret is compared in constant time.
 */
import { createHash, timingSafeEqual } from 'node:crypto';

import { revalidateTag } from 'next/cache';
import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';

const BodySchema = z.strictObject({
  tags: z
    .array(
      z
        .string()
        .regex(/^[a-z]+(:[A-Za-z0-9_-]+)?$/)
        .max(128),
    )
    .min(1)
    .max(50),
});

function safeEqual(a: string, b: string): boolean {
  // Hash both sides so lengths match and timing does not leak the secret's length.
  const ha = createHash('sha256').update(a).digest();
  const hb = createHash('sha256').update(b).digest();
  return timingSafeEqual(ha, hb);
}

export async function POST(request: NextRequest) {
  const secret = process.env.REVALIDATE_SECRET;
  const provided = request.headers.get('x-revalidate-secret') ?? '';
  if (!secret || !safeEqual(provided, secret)) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 });
  }
  const parsed = BodySchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ ok: false }, { status: 400 });

  // expire: 0 → the very next visitor gets fresh data. The 'max' profile would serve
  // one more stale page first, and a stale price must not be shown after a change.
  for (const tag of parsed.data.tags) revalidateTag(tag, { expire: 0 });
  return NextResponse.json({ ok: true, revalidated: parsed.data.tags.length });
}
