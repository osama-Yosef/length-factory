import { describe, expect, it } from 'vitest';

import { isWeakPassword, passwordScore } from '../src/password.js';

describe('isWeakPassword', () => {
  it.each(['short1!', 'password', '12345678', 'aaaaaaaaaa', 'qwertyuiop', 'abcdefgh', 'Egypt123'])('%s is weak', (pw) => {
    expect(isWeakPassword(pw)).toBe(true);
  });

  it.each(['Steam-Iron-2026!', 'tolo saqet black copper', 'Kx9#mQ2vL'])('%s is acceptable', (pw) => {
    expect(isWeakPassword(pw)).toBe(false);
  });

  it('refuses passwords built from the user’s own details', () => {
    expect(isWeakPassword('mohamed#2026', { email: 'mohamed@example.com' })).toBe(true);
    expect(isWeakPassword('x01012345678', { phone: '01012345678' })).toBe(true);
  });
});

describe('passwordScore', () => {
  it('grows with length and variety', () => {
    expect(passwordScore('')).toBe(0);
    expect(passwordScore('password')).toBe(1);
    expect(passwordScore('Kx9mq2vlp')).toBe(3);
    expect(passwordScore('Steam-Iron-2026!')).toBe(4);
  });
});
