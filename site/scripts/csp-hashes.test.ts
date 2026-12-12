import { describe, expect, it } from 'vitest';

import { flatSegmentName, inlineScriptHashes, withMetaCsp } from './csp-hashes.mjs';

describe('csp-hashes', () => {
  it('hashes inline scripts only, once each', () => {
    const html =
      '<html><head></head><body><script src="/_next/a.js"></script><script>self.x=1</script><script>self.x=1</script></body></html>';
    const hashes = inlineScriptHashes(html) as string[];
    expect(hashes).toHaveLength(1);
    expect(hashes[0]).toMatch(/^sha256-[A-Za-z0-9+/]+=*$/);
  });

  it('puts the policy first in <head>', () => {
    const out = withMetaCsp('<html><head lang="ar"><title>x</title></head></html>', "script-src 'self'") as string;
    expect(out).toContain('<head lang="ar"><meta http-equiv="Content-Security-Policy" content="script-src \'self\'">');
  });

  it('flattens prefetch segment paths the way the browser requests them', () => {
    expect(flatSegmentName('__next.!KHNpdGUp/models/__PAGE__.txt')).toBe('__next.!KHNpdGUp.models.__PAGE__.txt');
  });
});
