/**
 * Runs `fn` once the page has painted and settled: on the visitor's first interaction, or
 * after the page has loaded plus `IDLE_DELAY_MS` and an idle moment, whichever comes first.
 * Used for work that loads Firebase (and with it App Check / reCAPTCHA, more main-thread
 * work than the page itself) but that the first paint does not need.
 * Returns a cancel function.
 */
export const IDLE_DELAY_MS = 3_000;
const WAKE_EVENTS = ['pointerdown', 'keydown', 'scroll', 'touchstart'] as const;

export function afterFirstPaint(fn: () => void): () => void {
  let done = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let idle: number | undefined;
  const cleanup = () => {
    if (timer !== undefined) clearTimeout(timer);
    if (idle !== undefined) window.cancelIdleCallback?.(idle);
    window.removeEventListener('load', arm);
    for (const e of WAKE_EVENTS) window.removeEventListener(e, run);
  };
  function run() {
    if (done) return;
    done = true;
    cleanup();
    fn();
  }
  function arm() {
    timer = setTimeout(() => {
      if (typeof window.requestIdleCallback === 'function') {
        idle = window.requestIdleCallback(run, { timeout: 2_000 });
      } else run();
    }, IDLE_DELAY_MS);
  }
  for (const e of WAKE_EVENTS) window.addEventListener(e, run, { once: true, passive: true });
  if (document.readyState === 'complete') arm();
  else window.addEventListener('load', arm, { once: true });
  return () => {
    done = true;
    cleanup();
  };
}
