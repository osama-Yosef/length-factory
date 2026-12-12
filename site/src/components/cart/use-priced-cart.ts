'use client';

/**
 * Prices the cart in the browser with today's catalog (same @lf/shared code as the server)
 * and flags lines that changed since they were added: hidden model, inactive option,
 * expired bundle (T073). The admin app prices the order again from the catalog when it
 * approves it (Spark plan), so the total shown here is an estimate.
 */
import {
  computeCartTotals,
  DEFAULT_DELIVERY_SETTINGS,
  DomainError,
  estimateReadyDate,
  priceCartLine,
  type CartLine,
  type CartTotals,
  type Offer,
  type PricedLine,
  type PricedModel,
} from '@lf/shared';
import { useEffect, useMemo, useState } from 'react';

import { fetchLiveCatalog } from '@/lib/live-catalog';
import { expiredDiscountNotices, nextOfferChange } from '@/lib/offers-logic';

export interface CartModelInfo extends PricedModel {
  slug: string;
  baseImage: { publicId: string; width: number; height: number };
  bodyMask: { publicId: string; width: number; height: number };
  accessoryMask: { publicId: string; width: number; height: number };
  comboImages: Record<string, { publicId: string; width: number; height: number }>;
}

export interface CartRow {
  line: CartLine;
  priced?: PricedLine;
  /** why this line cannot be ordered as it is */
  problem?: string;
}

interface Catalog {
  models: Record<string, CartModelInfo>;
  offers: Offer[];
  estimatedDays: number;
}

const PROBLEMS: Record<string, string> = {
  NOT_FOUND: 'الموديل ده مابقاش متاح. امسحه من السلة.',
  OPTION_UNAVAILABLE: 'التخانة أو اللون ده مابقاش متاح. امسح الصنف واختار تاني.',
  OFFER_EXPIRED:
    'عرض الباكدج ده خلص، فمينفعش يتطلب بسعره. امسحه من السلة واطلب الموديلات بالسعر العادي.',
  INVALID_INPUT: 'الصنف ده ناقص بيانات. امسحه واختاره تاني.',
};

async function loadCatalog(force: boolean): Promise<Catalog> {
  // One read of the public catalog (Spark plan): a hidden or deleted model is simply
  // not in it, and is treated as "not available".
  const live = await fetchLiveCatalog(force);
  const models: Record<string, CartModelInfo> = {};
  for (const d of live.rawModels) {
    if (d.status !== 'published') continue;
    const id = String(d.id);
    models[id] = {
      id,
      slug: String(d.slug),
      name: String(d.name),
      thicknesses: (d.thicknesses ?? []) as CartModelInfo['thicknesses'],
      bodyColors: (d.bodyColors ?? []) as CartModelInfo['bodyColors'],
      accessoryColors: (d.accessoryColors ?? []) as CartModelInfo['accessoryColors'],
      baseImage: d.baseImage as CartModelInfo['baseImage'],
      bodyMask: d.bodyMask as CartModelInfo['bodyMask'],
      accessoryMask: d.accessoryMask as CartModelInfo['accessoryMask'],
      comboImages: (d.comboImages ?? {}) as CartModelInfo['comboImages'],
    };
  }
  return { models, offers: live.offers, estimatedDays: live.estimatedDays };
}

export function usePricedCart(lines: CartLine[]) {
  const modelIds = useMemo(() => {
    const ids = new Set<string>();
    for (const l of lines) {
      if (l.kind === 'model') ids.add(l.modelId);
      else l.selections.forEach((s) => ids.add(s.modelId));
    }
    return [...ids].sort();
  }, [lines]);
  const key = modelIds.join(',');

  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [error, setError] = useState(false);
  const [reloadTick, setReloadTick] = useState(0);
  const [loadedAt, setLoadedAt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    loadCatalog(reloadTick > 0)
      .then((c) => {
        if (cancelled) return;
        setCatalog(c);
        setError(false);
        setLoadedAt(Date.now());
      })
      .catch(() => !cancelled && setError(true));
    return () => {
      cancelled = true;
    };
  }, [key, reloadTick]);

  // An offer that starts or ends while the cart is open: re-price at that moment.
  useEffect(() => {
    if (!catalog || !loadedAt) return;
    const next = nextOfferChange(catalog.offers, loadedAt);
    if (next === null) return;
    const wait = Math.min(Math.max(next - Date.now() + 500, 0), 2_147_000_000);
    const id = window.setTimeout(() => setReloadTick((t) => t + 1), wait);
    return () => window.clearTimeout(id);
  }, [catalog, loadedAt]);

  const result = useMemo(() => {
    if (!catalog) return null;
    const rows: CartRow[] = lines.map((line) => {
      try {
        return {
          line,
          priced: priceCartLine({
            line,
            models: catalog.models,
            offers: catalog.offers,
            now: loadedAt,
          }),
        };
      } catch (err) {
        const reason = err instanceof DomainError ? err.reason : 'INVALID_INPUT';
        return { line, problem: PROBLEMS[reason] ?? PROBLEMS.INVALID_INPUT };
      }
    });
    const pricedLines = rows.flatMap((r) => (r.priced ? [r.priced] : []));
    const totals: CartTotals = computeCartTotals(pricedLines);
    const readyDate = estimateReadyDate(
      new Date(loadedAt),
      catalog.estimatedDays,
      DEFAULT_DELIVERY_SETTINGS,
    );
    const expiredOffers = expiredDiscountNotices(
      lines,
      rows.map((r) => r.priced),
      catalog.offers,
      loadedAt,
    );
    return {
      rows,
      totals,
      hasProblems: rows.some((r) => r.problem),
      estimatedDays: catalog.estimatedDays,
      readyDate,
      models: catalog.models,
      expiredOffers,
    };
  }, [catalog, lines, loadedAt]);

  return {
    status: error ? ('error' as const) : result ? ('ready' as const) : ('loading' as const),
    ...result,
    reload: () => setReloadTick((t) => t + 1),
  };
}

/** "الخميس 17 ديسمبر" for a YYYY-MM-DD shop date. */
export function formatReadyDate(isoDate: string): string {
  return new Intl.DateTimeFormat('ar-EG', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'Africa/Cairo',
  }).format(new Date(`${isoDate}T10:00:00Z`));
}
