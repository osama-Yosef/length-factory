import { describe, expect, it } from 'vitest';

import { heartbeatAction, HEARTBEAT_EVERY_MS, INACTIVITY_LIMIT_MS } from './session';

const now = Date.UTC(2026, 11, 10, 12);

describe('heartbeatAction (FR-003)', () => {
  it('writes on the first visit', () => {
    expect(heartbeatAction(null, now)).toBe('write');
  });
  it('writes at most once a day', () => {
    expect(heartbeatAction(now - 60_000, now)).toBe('none');
    expect(heartbeatAction(now - HEARTBEAT_EVERY_MS + 1, now)).toBe('none');
    expect(heartbeatAction(now - HEARTBEAT_EVERY_MS, now)).toBe('write');
  });
  it('expires after 30 idle days, not before', () => {
    expect(heartbeatAction(now - INACTIVITY_LIMIT_MS, now)).toBe('write');
    expect(heartbeatAction(now - INACTIVITY_LIMIT_MS - 1, now)).toBe('expire');
  });
});
