'use client';

/**
 * T139 — A model published after the last build has no page of its own yet. Cloudflare
 * Pages serves 404.html for it; this component sees the /models/{slug} address, finds the
 * model in the live catalog and shows the full model page. Anything else stays a 404.
 */
import Link from 'next/link';
import { useEffect, useState, type ReactNode } from 'react';

import { ModelConfigurator } from '@/app/(site)/models/[slug]/model-configurator';
import { Footer } from '@/components/layout/footer';
import { Header } from '@/components/layout/header';
import { Skeleton } from '@/components/ui/skeleton';
import { CartProvider } from '@/lib/cart';
import { discountOffersFor, type CatalogModel } from '@/lib/catalog-shape';
import { fetchLiveCatalog, type LiveCatalog } from '@/lib/live-catalog';
import { SessionProvider } from '@/lib/session';

const MODEL_PATH = /^\/models\/([a-z0-9]+(?:-[a-z0-9]+)*)\/?$/;

type State =
  | { kind: 'not-found' }
  | { kind: 'loading' }
  | { kind: 'model'; model: CatalogModel; catalog: LiveCatalog };

export function LateModelPage({ notFound }: { notFound: ReactNode }) {
  const [state, setState] = useState<State>({ kind: 'not-found' });

  useEffect(() => {
    const slug = MODEL_PATH.exec(window.location.pathname)?.[1];
    if (!slug) return;
    let cancelled = false;
    /* eslint-disable-next-line react-hooks/set-state-in-effect -- the address is only known in the browser */
    setState({ kind: 'loading' });
    fetchLiveCatalog()
      .then((catalog) => {
        if (cancelled) return;
        const model = catalog.models.find((m) => m.slug === slug);
        setState(model ? { kind: 'model', model, catalog } : { kind: 'not-found' });
      })
      .catch(() => !cancelled && setState({ kind: 'not-found' }));
    return () => {
      cancelled = true;
    };
  }, []);

  if (state.kind === 'not-found') return notFound;

  return (
    <SessionProvider>
      <CartProvider>
        <Header />
        <main id="main" className="flex-1">
          <article className="mx-auto max-w-7xl px-4 py-8 md:px-6 md:py-12">
            {state.kind === 'loading' ? (
              <div className="grid gap-6 lg:grid-cols-2" aria-busy="true" aria-label="بيحمّل الموديل">
                <Skeleton className="aspect-[4/3] w-full" />
                <Skeleton className="h-80 w-full" />
              </div>
            ) : (
              <>
                <nav aria-label="مسار الصفحة" className="mb-6 text-sm text-ink-muted">
                  <Link href="/models" className="hover:text-ink">
                    الموديلات
                  </Link>
                  <span aria-hidden className="mx-2">
                    ‹
                  </span>
                  <span className="text-ink">{state.model.name}</span>
                </nav>
                <header className="mb-8 flex flex-col gap-3">
                  <p className="text-sm font-medium text-brand-orange">{state.model.type}</p>
                  <h1 className="font-display text-3xl font-extrabold md:text-5xl">
                    <span className="metal-text">{state.model.name}</span>
                  </h1>
                  <p className="max-w-2xl text-ink-muted">{state.model.description}</p>
                </header>
                <ModelConfigurator
                  model={state.model}
                  offers={discountOffersFor(state.catalog.offers, state.model.id)}
                />
              </>
            )}
          </article>
        </main>
        <Footer />
      </CartProvider>
    </SessionProvider>
  );
}
