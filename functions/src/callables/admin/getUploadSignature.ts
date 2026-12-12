/**
 * T040 (code part) — Signed Cloudinary uploads replace the old unsigned preset.
 * Admin only. The client gets a signature for ONE folder/public_id prefix; it can't
 * choose where to upload or what transformations to apply.
 *
 * Cloudinary rejects a signed request whose timestamp is older than 1 hour; the website
 * and app request a fresh signature right before each upload and treat it as valid for
 * 10 minutes (`expiresAt`).
 */
import { createHash, randomUUID } from 'node:crypto';

import { GetUploadSignatureInputSchema } from '@lf/shared';
import { defineSecret, defineString } from 'firebase-functions/params';

import { secureCallable } from '../../lib/callable.js';

export const CLOUDINARY_API_SECRET = defineSecret('CLOUDINARY_API_SECRET');
export const CLOUDINARY_API_KEY = defineString('CLOUDINARY_API_KEY');
export const CLOUDINARY_CLOUD_NAME = 'dytgdp642';

const ROOT = 'length_factory';

/** Cloudinary signature: SHA-1 of the sorted `k=v` pairs joined by `&`, plus the secret. */
export function signParams(params: Record<string, string | number>, secret: string): string {
  const toSign = Object.keys(params)
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join('&');
  return createHash('sha1').update(toSign + secret).digest('hex');
}

export const getUploadSignature = secureCallable(
  {
    name: 'getUploadSignature',
    schema: GetUploadSignatureInputSchema,
    role: 'admin',
    rateLimit: { max: 60, windowSec: 60 },
    secrets: [CLOUDINARY_API_SECRET],
  },
  async ({ purpose, modelId }) => {
    const folder = purpose === 'offer' ? `${ROOT}/offers` : `${ROOT}/models/${modelId ?? 'unassigned'}`;
    const timestamp = Math.floor(Date.now() / 1000);
    const publicId = `${purpose}-${randomUUID()}`;
    const params = { folder, public_id: publicId, timestamp };
    return {
      cloudName: CLOUDINARY_CLOUD_NAME,
      apiKey: CLOUDINARY_API_KEY.value(),
      folder,
      publicId,
      timestamp,
      signature: signParams(params, CLOUDINARY_API_SECRET.value()),
      expiresAt: (timestamp + 10 * 60) * 1000,
    };
  },
);
