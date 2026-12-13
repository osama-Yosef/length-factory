import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { afterFirstPaint } from './after-first-paint';

/** A minimal window: event listeners, and no requestIdleCallback (the timer path). */
function stubPage(readyState: 'loading' | 'complete') {
  const listeners = new Map<string, Set<() => void>>();
  const win = {
    addEventListener: (type: string, fn: () => void) => {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type)!.add(fn);
    },
    removeEventListener: (type: string, fn: () => void) => listeners.get(type)?.delete(fn),
  };
  vi.stubGlobal('window', win);
  vi.stubGlobal('document', { readyState });
  const fire = (type: string) => [...(listeners.get(type) ?? [])].forEach((fn) => fn());
  const count = () => [...listeners.values()].reduce((n, s) => n + s.size, 0);
  return { fire, count };
}

describe('afterFirstPaint', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('waits for load, then the idle delay', () => {
    const page = stubPage('loading');
    const fn = vi.fn();
    afterFirstPaint(fn);
    vi.advanceTimersByTime(10_000);
    expect(fn).not.toHaveBeenCalled();
    page.fire('load');
    vi.advanceTimersByTime(2_999);
    expect(fn).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(fn).toHaveBeenCalledOnce();
  });

  it('runs at once on the first interaction, only once, and removes its listeners', () => {
    const page = stubPage('complete');
    const fn = vi.fn();
    afterFirstPaint(fn);
    page.fire('scroll');
    page.fire('pointerdown');
    vi.advanceTimersByTime(10_000);
    expect(fn).toHaveBeenCalledOnce();
    expect(page.count()).toBe(0);
  });

  it('cancel stops it for good', () => {
    const page = stubPage('complete');
    const fn = vi.fn();
    const cancel = afterFirstPaint(fn);
    cancel();
    page.fire('keydown');
    vi.advanceTimersByTime(10_000);
    expect(fn).not.toHaveBeenCalled();
    expect(page.count()).toBe(0);
  });
});
