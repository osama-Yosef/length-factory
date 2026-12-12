import { describe, expect, it } from 'vitest';

import { buildCsp, createNonce, isPrivatePath } from './csp';

const prod = {
  isDev: false,
  useEmulators: false,
  projectId: 'length-factory',
  authDomain: 'length-factory.firebaseapp.com',
};

const directive = (csp: string, name: string) =>
  csp.split('; ').find((d) => d.startsWith(`${name} `)) ?? '';

describe('isPrivatePath', () => {
  it('marks personal pages as private', () => {
    for (const p of [
      '/login',
      '/register',
      '/cart',
      '/orders',
      '/orders/abc',
      '/account',
      '/reset-password',
    ]) {
      expect(isPrivatePath(p), p).toBe(true);
    }
  });
  it('keeps the public catalog static', () => {
    for (const p of ['/', '/models', '/models/tolo-saqet', '/offers', '/accountant', '/cartoon']) {
      expect(isPrivatePath(p), p).toBe(false);
    }
  });
});

describe('buildCsp', () => {
  it('private pages: nonce + strict-dynamic, no unsafe-inline scripts', () => {
    const csp = buildCsp({ ...prod, nonce: 'abc123' });
    const script = directive(csp, 'script-src');
    expect(script).toContain("'nonce-abc123'");
    expect(script).toContain("'strict-dynamic'");
    expect(script).not.toContain("'unsafe-inline'");
    expect(script).not.toContain("'unsafe-eval'");
  });

  it('public pages: no nonce, but framing, plugins and foreign forms are blocked', () => {
    const csp = buildCsp(prod);
    expect(directive(csp, 'script-src')).not.toContain('nonce-');
    expect(directive(csp, 'frame-ancestors')).toBe("frame-ancestors 'none'");
    expect(directive(csp, 'object-src')).toBe("object-src 'none'");
    expect(directive(csp, 'form-action')).toBe("form-action 'self'");
    expect(directive(csp, 'base-uri')).toBe("base-uri 'self'");
  });

  it('allows only the expected backends', () => {
    const connect = directive(buildCsp(prod), 'connect-src');
    expect(connect).toContain('https://europe-west1-length-factory.cloudfunctions.net');
    expect(connect).toContain('https://firestore.googleapis.com');
    expect(connect).not.toContain('http://');
    expect(connect).not.toContain('*.googleapis.com');
  });

  it('production upgrades insecure requests; emulators/dev do not', () => {
    expect(buildCsp(prod)).toContain('upgrade-insecure-requests');
    const local = buildCsp({ isDev: true, useEmulators: true });
    expect(local).not.toContain('upgrade-insecure-requests');
    expect(directive(local, 'connect-src')).toContain('http://127.0.0.1:*');
    expect(directive(local, 'script-src')).toContain("'unsafe-eval'");
  });
});

describe('createNonce', () => {
  it('is random and at least 128 bits', () => {
    const a = createNonce();
    const b = createNonce();
    expect(a).not.toBe(b);
    expect(atob(a)).toHaveLength(16);
  });
});
