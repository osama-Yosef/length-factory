import { describe, expect, it } from 'vitest';

import { decodeFields } from './firestore-rest';

describe('decodeFields', () => {
  it('turns typed REST values into plain JSON', () => {
    expect(
      decodeFields({
        n: { integerValue: '45000' },
        d: { doubleValue: 1.5 },
        s: { stringValue: 'طوله' },
        b: { booleanValue: true },
        t: { timestampValue: '2026-12-12T00:00:00Z' },
        z: { nullValue: null },
        a: { arrayValue: { values: [{ mapValue: { fields: { id: { stringValue: 't1' } } } }] } },
        e: { arrayValue: {} },
        m: { mapValue: {} },
      }),
    ).toEqual({
      n: 45000,
      d: 1.5,
      s: 'طوله',
      b: true,
      t: Date.UTC(2026, 11, 12),
      z: null,
      a: [{ id: 't1' }],
      e: [],
      m: {},
    });
  });
});
