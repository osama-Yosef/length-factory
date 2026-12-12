import { describe, expect, it } from 'vitest';

import { buildCsp, isPrivatePath } from './csp';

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
  it('per-page policy: exactly the hashed inline scripts, no unsafe-inline', () => {
    const csp = buildCsp({ ...prod, hashes: ['sha256-abc='], meta: true });
    const script = directive(csp, 'script-src');
    expect(script).toContain("'sha256-abc='");
    expect(script).not.toContain("'unsafe-inline'");
    expect(script).not.toContain("'unsafe-eval'");
    // ignored inside <meta>; the _headers baseline sends it
    expect(directive(csp, 'frame-ancestors')).toBe('');
  });

  it('baseline header: framing, plugins and foreign forms are blocked', () => {
    const csp = buildCsp(prod);
    expect(directive(csp, 'frame-ancestors')).toBe("frame-ancestors 'none'");
    expect(directive(csp, 'object-src')).toBe("object-src 'none'");
    expect(directive(csp, 'form-action')).toBe("form-action 'self'");
    expect(directive(csp, 'base-uri')).toBe("base-uri 'self'");
  });

  it('allows only the expected backends', () => {
    const connect = directive(buildCsp(prod), 'connect-src');
    expect(connect).not.toContain('cloudfunctions.net');
    expect(connect).toContain('https://api.pwnedpasswords.com');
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
