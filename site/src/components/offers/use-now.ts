'use client';

import { useSyncExternalStore } from 'react';

function subscribeSeconds(onTick: () => void) {
  const id = window.setInterval(onTick, 1000);
  return () => window.clearInterval(id);
}
const currentSecond = () => Math.floor(Date.now() / 1000) * 1000;

/**
 * The browser's clock, ticking every second. `null` on the server and during hydration,
 * so server and first client render match. Pages are cached for minutes; this lets offers
 * appear and disappear exactly on time in the browser.
 */
export function useNowSecond(): number | null {
  return useSyncExternalStore(subscribeSeconds, currentSecond, () => null);
}
