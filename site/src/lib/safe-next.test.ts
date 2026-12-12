import { describe, expect, it } from 'vitest';

import { loginUrlFor, safeNextPath } from './safe-next';

describe('safeNextPath', () => {
  it('keeps internal paths with their query', () => {
    expect(safeNextPath('/cart')).toBe('/cart');
    expect(safeNextPath('%2Forders%2Fabc%3Ftab%3D1')).toBe('/orders/abc?tab=1');
  });

  it.each([
    'https://evil.example',
    '//evil.example/x',
    '/\\evil.example',
    'javascript:alert(1)',
    '%2F%2Fevil.example',
    '/%5Cevil.example',
    '/login',
    '/logout?x=1',
    '',
    null,
  ])('falls back for %s', (bad) => {
    expect(safeNextPath(bad)).toBe('/');
  });
});

describe('loginUrlFor', () => {
  it('encodes the page to come back to', () => {
    expect(loginUrlFor('/orders/abc')).toBe('/login?next=%2Forders%2Fabc');
  });
});
