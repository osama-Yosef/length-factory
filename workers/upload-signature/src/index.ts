/**
 * T143 — Signs Cloudinary uploads for the admin app (Spark plan, research R17).
 *
 *   POST /sign   Authorization: Bearer <Firebase ID token>   { purpose, modelId? }
 *
 *  1. the ID token is verified with Google's public keys (issuer + audience = the project,
 *     not expired) — `jose`;
 *  2. `users/{uid}` is read from Firestore REST WITH THAT SAME TOKEN, so the security
 *     rules decide what it may see; it must be an active admin;
 *  3. the Worker picks the folder and a random public id, and signs only those. The
 *     Cloudinary secret lives in a Worker secret and never reaches the app.
 * Any failure answers with a bare status: nothing to learn from probing it.
 */
import { GetUploadSignatureInputSchema } from '@lf/shared';
import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose';

export interface Env {
  FIREBASE_PROJECT_ID: string;
  CLOUDINARY_CLOUD_NAME: string;
  CLOUDINARY_API_KEY: string;
  CLOUDINARY_API_SECRET: string;
  ALLOWED_ORIGINS?: string;
  /** tests / local emulators only */
  FIRESTORE_BASE_URL?: string;
}

export interface Deps {
  /** uid of a valid ID token for this project, or null */
  verifyToken(token: string, env: Env): Promise<string | null>;
  /** `users/{uid}` read with the caller's own token, or null */
  readProfile(uid: string, token: string, env: Env): Promise<{ role?: unknown; isActive?: unknown } | null>;
  now(): number;
  randomId(): string;
}

const ROOT = 'length_factory';
const GOOGLE_JWKS = 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';
let jwks: JWTVerifyGetKey | undefined;

export const defaultDeps: Deps = {
  async verifyToken(token, env) {
    jwks ??= createRemoteJWKSet(new URL(GOOGLE_JWKS));
    try {
      const { payload } = await jwtVerify(token, jwks, {
        issuer: `https://securetoken.google.com/${env.FIREBASE_PROJECT_ID}`,
        audience: env.FIREBASE_PROJECT_ID,
        algorithms: ['RS256'],
      });
      return typeof payload.sub === 'string' && payload.sub ? payload.sub : null;
    } catch {
      return null;
    }
  },
  async readProfile(uid, token, env) {
    const base = env.FIRESTORE_BASE_URL ?? 'https://firestore.googleapis.com';
    const res = await fetch(
      `${base}/v1/projects/${env.FIREBASE_PROJECT_ID}/databases/(default)/documents/users/${encodeURIComponent(uid)}`,
      { headers: { Authorization: `Bearer ${token}` } },
    );
    if (!res.ok) return null;
    const body = (await res.json()) as {
      fields?: { role?: { stringValue?: string }; isActive?: { booleanValue?: boolean } };
    };
    return { role: body.fields?.role?.stringValue, isActive: body.fields?.isActive?.booleanValue };
  },
  now: () => Date.now(),
  randomId: () => crypto.randomUUID(),
};

/** Cloudinary signature: SHA-1 hex of the sorted `k=v` pairs joined by `&`, plus the secret. */
export async function signParams(params: Record<string, string | number>, secret: string): Promise<string> {
  const toSign = Object.keys(params)
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join('&');
  const digest = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(toSign + secret));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function corsHeaders(request: Request, env: Env): Record<string, string> {
  const origin = request.headers.get('Origin');
  const allowed = (env.ALLOWED_ORIGINS ?? '').split(',').map((o) => o.trim()).filter(Boolean);
  if (!origin || !allowed.includes(origin)) return {};
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'POST',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type',
    'Access-Control-Max-Age': '600',
    Vary: 'Origin',
  };
}

export async function handle(request: Request, env: Env, deps: Deps = defaultDeps): Promise<Response> {
  const cors = corsHeaders(request, env);
  const status = (code: number) =>
    new Response(null, { status: code, headers: { ...cors, 'Cache-Control': 'no-store' } });

  // A browser from another site gets no CORS headers, so it cannot read any answer.
  if (request.headers.get('Origin') && !cors['Access-Control-Allow-Origin']) return status(403);
  if (request.method === 'OPTIONS') return status(204);
  if (new URL(request.url).pathname !== '/sign') return status(404);
  if (request.method !== 'POST') return status(405);

  const token = /^Bearer (.+)$/.exec(request.headers.get('Authorization') ?? '')?.[1];
  if (!token) return status(401);
  const uid = await deps.verifyToken(token, env);
  if (!uid) return status(401);
  const profile = await deps.readProfile(uid, token, env);
  if (!profile || profile.role !== 'admin' || profile.isActive !== true) return status(403);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return status(400);
  }
  const input = GetUploadSignatureInputSchema.safeParse(body);
  if (!input.success) return status(400);

  const { purpose, modelId } = input.data;
  const folder = purpose === 'offer' ? `${ROOT}/offers` : `${ROOT}/models/${modelId ?? 'unassigned'}`;
  const timestamp = Math.floor(deps.now() / 1000);
  const publicId = `${purpose}-${deps.randomId()}`;
  const signature = await signParams({ folder, public_id: publicId, timestamp }, env.CLOUDINARY_API_SECRET);
  return Response.json(
    {
      cloudName: env.CLOUDINARY_CLOUD_NAME,
      apiKey: env.CLOUDINARY_API_KEY,
      folder,
      publicId,
      timestamp,
      signature,
      // Cloudinary accepts a signature for 1 hour; the app uses it right away.
      expiresAt: (timestamp + 10 * 60) * 1000,
    },
    { headers: { ...cors, 'Cache-Control': 'no-store' } },
  );
}

export default {
  fetch: (request: Request, env: Env) => handle(request, env),
};
