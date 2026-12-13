'use client';

/**
 * T139 — The catalog as it is NOW, read in the browser from the same public document the
 * build used (`publicCatalog/current`) plus `publicConfig/delivery`: two small REST reads,
 * no Firebase SDK, shared by every component on the page and refreshed after a minute.
 * Static pages render the build snapshot first, then switch to this.
 *
 * The read needs an App Check token, and getting one loads Firebase and reCAPTCHA
 * (more main-thread work than the page itself). Pages that already show the build
 * snapshot wait until the visitor interacts or the page has been idle for a moment,
 * so the first paint never waits on it. Prices are read again when ordering.
 */
import type { Offer } from '@lf/shared';
import { useEffect, useState } from 'react';

import { afterFirstPaint } from './after-first-paint';
import { catalogFromDoc, deliveryDaysFrom, type CatalogModel } from './catalog-shape';
import { readPublicDoc } from './firestore-rest';

export interface LiveCatalog {
  /** documents as stored (all options, with `isActive`): what pricing needs */
  rawModels: Array<Record<string, unknown>>;
  /** published models as the pages show them (inactive options removed) */
  models: CatalogModel[];
  offers: Offer[];
  estimatedDays: number;
  loadedAt: number;
}

const MAX_AGE_MS = 60_000;
let cached: { at: number; value: Promise<LiveCatalog> } | undefined;

export function fetchLiveCatalog(force = false): Promise<LiveCatalog> {
  const now = Date.now();
  if (!force && cached && now - cached.at < MAX_AGE_MS) return cached.value;
  const value = Promise.all([
    readPublicDoc('publicCatalog/current'),
    readPublicDoc('publicConfig/delivery').catch(() => null),
  ]).then(([doc, delivery]) => {
    const { models, offers } = catalogFromDoc(doc);
    return {
      rawModels: Array.isArray(doc?.models) ? (doc.models as Array<Record<string, unknown>>) : [],
      models,
      offers,
      estimatedDays: deliveryDaysFrom(delivery),
      loadedAt: Date.now(),
    };
  });
  // A failed read is not cached: the next caller tries again.
  value.catch(() => {
    if (cached?.value === value) cached = undefined;
  });
  cached = { at: now, value };
  return value;
}

/** `undefined` until the live catalog arrives (keep showing the build snapshot). */
export function useLiveCatalog(): LiveCatalog | undefined {
  const [live, setLive] = useState<LiveCatalog>();
  useEffect(() => {
    let cancelled = false;
    const load = () => {
      fetchLiveCatalog()
        .then((c) => !cancelled && setLive(c))
        .catch(() => undefined);
    };
    // Already fetched or on its way (the cart, another component): use it now.
    const cancelWait =
      cached && Date.now() - cached.at < MAX_AGE_MS ? (load(), () => {}) : afterFirstPaint(load);
    return () => {
      cancelled = true;
      cancelWait();
    };
  }, []);
  return live;
}
