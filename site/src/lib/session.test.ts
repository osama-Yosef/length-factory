import { describe, expect, it } from 'vitest';

import { SESSION_LIMIT_MS, sessionVerdict } from './session';

const now = Date.UTC(2026, 11, 10, 12);

describe('sessionVerdict (FR-003, Spark: 30 days from sign-in)', () => {
  it('keeps a recent sign-in', () => {
    expect(sessionVerdict(now - 60_000, null, now)).toBe('ok');
    expect(sessionVerdict(now - SESSION_LIMIT_MS, null, now)).toBe('ok');
  });
  it('ends 30 days after the sign-in', () => {
    expect(sessionVerdict(now - SESSION_LIMIT_MS - 1, null, now)).toBe('expired');
  });
  it('ends every sign-in older than "sign out everywhere", not newer ones', () => {
    expect(sessionVerdict(now - 10_000, now - 5_000, now)).toBe('revoked');
    expect(sessionVerdict(now - 1_000, now - 5_000, now)).toBe('ok');
  });
});
