import { createHash } from 'node:crypto';

import { describe, expect, it } from 'vitest';

import { handle, signParams, type Deps, type Env } from './index';

const env: Env = {
  FIREBASE_PROJECT_ID: 'demo-length-factory',
  CLOUDINARY_CLOUD_NAME: 'demo-cloud',
  CLOUDINARY_API_KEY: 'test-key',
  CLOUDINARY_API_SECRET: 'test-secret',
  ALLOWED_ORIGINS: 'https://factory.example',
};

const deps = (role: string, isActive = true): Deps => ({
  verifyToken: async (t) => (t === 'good' ? 'u1' : null),
  readProfile: async () => ({ role, isActive }),
  now: () => 1_800_000_000_000,
  randomId: () => 'fixed-id',
});

const req = (body: unknown, init: { token?: string; origin?: string; method?: string; path?: string } = {}) =>
  new Request(`https://signer.example${init.path ?? '/sign'}`, {
    method: init.method ?? 'POST',
    headers: {
      ...(init.token !== undefined ? { Authorization: `Bearer ${init.token}` } : {}),
      ...(init.origin ? { Origin: init.origin } : {}),
      'Content-Type': 'application/json',
    },
    body: init.method === 'OPTIONS' || init.method === 'GET' ? undefined : JSON.stringify(body),
  });

describe('upload signer', () => {
  it('signs one folder and a random public id for an active admin', async () => {
    const res = await handle(req({ purpose: 'combo', modelId: 'tolo-saqet' }, { token: 'good' }), env, deps('admin'));
    expect(res.status).toBe(200);
    const b = (await res.json()) as Record<string, unknown>;
    expect(b).toMatchObject({
      folder: 'length_factory/models/tolo-saqet',
      publicId: 'combo-fixed-id',
      timestamp: 1_800_000_000,
      apiKey: 'test-key',
    });
    const expected = createHash('sha1')
      .update('folder=length_factory/models/tolo-saqet&public_id=combo-fixed-id&timestamp=1800000000test-secret')
      .digest('hex');
    expect(b.signature).toBe(expected);
    expect(JSON.stringify(b)).not.toContain('test-secret');
  });

  it('refuses a missing or bad token, a worker, a suspended admin and bad input', async () => {
    expect((await handle(req({ purpose: 'offer' }), env, deps('admin'))).status).toBe(401);
    expect((await handle(req({ purpose: 'offer' }, { token: 'forged' }), env, deps('admin'))).status).toBe(401);
    expect((await handle(req({ purpose: 'offer' }, { token: 'good' }), env, deps('worker'))).status).toBe(403);
    expect((await handle(req({ purpose: 'offer' }, { token: 'good' }), env, deps('admin', false))).status).toBe(403);
    expect((await handle(req({ purpose: 'x' }, { token: 'good' }), env, deps('admin'))).status).toBe(400);
    expect(
      (await handle(req({ purpose: 'offer', folder: 'elsewhere' }, { token: 'good' }), env, deps('admin'))).status,
    ).toBe(400);
  });

  it('answers browsers only from the allowed origins', async () => {
    const ok = await handle(req({ purpose: 'offer' }, { token: 'good', origin: 'https://factory.example' }), env, deps('admin'));
    expect(ok.headers.get('Access-Control-Allow-Origin')).toBe('https://factory.example');
    const evil = await handle(req({ purpose: 'offer' }, { token: 'good', origin: 'https://evil.example' }), env, deps('admin'));
    expect(evil.status).toBe(403);
    expect(evil.headers.get('Access-Control-Allow-Origin')).toBeNull();
    expect((await handle(req(null, { method: 'GET', token: 'good' }), env, deps('admin'))).status).toBe(405);
    expect((await handle(req(null, { path: '/other', token: 'good' }), env, deps('admin'))).status).toBe(404);
  });

  it('signParams matches Cloudinary’s algorithm', async () => {
    expect(await signParams({ b: 2, a: 1 }, 's')).toBe(createHash('sha1').update('a=1&b=2s').digest('hex'));
  });
});
