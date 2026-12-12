'use client';

/**
 * T069 — Search by name and filter by type (FR-011). Filtering runs in the browser on the
 * static list, so the page stays static; the query is mirrored in the URL for sharing.
 */
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useMemo, useState } from 'react';

import { ModelCard } from '@/components/model-preview/ModelCard';
import { useReducedMotionSafe } from '@/components/motion';
import { EmptyState } from '@/components/ui/states';
import type { CatalogModel } from '@/lib/catalog-shape';
import { cn } from '@/lib/cn';
import { useLiveCatalog } from '@/lib/live-catalog';
import { modelDeals, type ModelDeal } from '@/lib/offers-logic';

export function ModelsBrowser({
  models: builtModels,
  deals: builtDeals = {},
}: {
  models: CatalogModel[];
  deals?: Record<string, ModelDeal>;
}) {
  // T139 — built list first, then the live catalog (new models, prices, offers).
  const live = useLiveCatalog();
  const models = live?.models ?? builtModels;
  const deals = useMemo(
    () => (live ? modelDeals(live.models, live.offers, live.loadedAt) : builtDeals),
    [live, builtDeals],
  );
  const { reduce } = useReducedMotionSafe();
  const types = useMemo(() => [...new Set(models.map((m) => m.type).filter(Boolean))], [models]);
  const [q, setQ] = useState('');
  const [type, setType] = useState('');

  // Read ?q=&type= once on load (the page itself is static).
  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    /* eslint-disable react-hooks/set-state-in-effect -- one-time sync from the URL after hydration */
    setQ(p.get('q') ?? '');
    setType(p.get('type') ?? '');
    /* eslint-enable react-hooks/set-state-in-effect */
  }, []);

  useEffect(() => {
    const p = new URLSearchParams();
    if (q.trim()) p.set('q', q.trim());
    if (type) p.set('type', type);
    const qs = p.toString();
    const target = qs ? `?${qs}` : '';
    // Only touch history when the query really changed (not on the first render).
    if (target !== window.location.search) {
      window.history.replaceState(null, '', target || window.location.pathname);
    }
  }, [q, type]);

  const needle = q.trim().toLowerCase();
  const shown = models.filter(
    (m) => (!type || m.type === type) && (!needle || m.name.toLowerCase().includes(needle)),
  );

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-4 md:flex-row md:items-center">
        <label className="relative flex-1">
          <span className="sr-only">ابحث باسم الموديل</span>
          <svg
            aria-hidden
            viewBox="0 0 24 24"
            className="pointer-events-none absolute start-4 top-1/2 size-5 -translate-y-1/2 text-ink-faint"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          >
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" strokeLinecap="round" />
          </svg>
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="ابحث باسم الموديل…"
            className="h-12 w-full rounded-sm border border-hairline bg-graphite-900/80 ps-12 pe-4 placeholder:text-ink-faint focus:border-brand-blue-light focus:outline-none"
          />
        </label>
        {types.length > 1 ? (
          <div
            role="group"
            aria-label="نوع الموديل"
            className="glass flex flex-wrap gap-1 rounded-sm p-1"
          >
            {['', ...types].map((t) => (
              <button
                key={t || 'all'}
                type="button"
                aria-pressed={type === t}
                onClick={() => setType(t)}
                className={cn(
                  'rounded-[10px] px-4 py-2 text-sm transition-colors',
                  type === t ? 'metal-blue text-white' : 'text-ink-muted hover:text-ink',
                )}
              >
                {t || 'الكل'}
              </button>
            ))}
          </div>
        ) : null}
      </div>

      <p className="text-sm text-ink-muted" aria-live="polite">
        {shown.length} موديل
      </p>

      {shown.length === 0 ? (
        <EmptyState
          title="مفيش موديل بالاسم ده"
          description="جرّب كلمة تانية أو شيل الفلتر."
          action={
            <button
              type="button"
              onClick={() => (setQ(''), setType(''))}
              className="text-brand-blue-light hover:underline"
            >
              اعرض كل الموديلات
            </button>
          }
        />
      ) : (
        <motion.ul layout={!reduce} className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          <AnimatePresence initial={false}>
            {shown.map((m, i) => (
              <motion.li
                key={m.id}
                layout={!reduce}
                initial={reduce ? false : { opacity: 0, y: 18 }}
                animate={{ opacity: 1, y: 0 }}
                exit={
                  reduce ? { opacity: 0, transition: { duration: 0 } } : { opacity: 0, scale: 0.96 }
                }
                transition={{ duration: 0.35, delay: reduce ? 0 : Math.min(i, 8) * 0.05 }}
              >
                <ModelCard model={m} deal={deals[m.id]} priority={i < 3} />
              </motion.li>
            ))}
          </AnimatePresence>
        </motion.ul>
      )}
    </div>
  );
}
