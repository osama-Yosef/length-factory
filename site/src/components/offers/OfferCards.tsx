'use client';

/**
 * T119 — Offer cards for the home page and /offers: a discount (old price struck through
 * next to the new one, on each model it covers) or a bundle (its models, the bundle price
 * vs. the pieces bought separately, and a button that opens the selector). Each shows a
 * live countdown to its end.
 */
import { formatEGP, type BundleOffer, type DiscountOffer, type Offer } from '@lf/shared';
import Link from 'next/link';
import { useState } from 'react';

import { ModelPreview } from '@/components/model-preview/ModelPreview';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import type { CatalogModel } from '@/lib/catalog-shape';
import { useLiveCatalog } from '@/lib/live-catalog';
import { bundlePartsFromCents, fromPrice, offerHeadline } from '@/lib/offers-logic';

import { BundleSelector } from './BundleSelector';
import { Countdown } from './Countdown';
import { useNowSecond } from './use-now';

function Thumb({ m, priority = false }: { m: CatalogModel; priority?: boolean }) {
  const body = m.bodyColors[0]!;
  const acc = m.accessoryColors[0]!;
  return (
    <div className="rounded-md bg-[radial-gradient(ellipse_at_50%_30%,#262c36_0%,#12151a_70%)] p-2">
      <ModelPreview
        modelName={m.name}
        baseImage={m.baseImage}
        bodyMask={m.bodyMask}
        accessoryMask={m.accessoryMask}
        comboImages={m.comboImages}
        bodyColor={body}
        accessoryColor={acc}
        width={320}
        priority={priority}
      />
    </div>
  );
}

export function DiscountOfferCard({
  offer,
  models,
  now,
  priority = false,
}: {
  offer: DiscountOffer;
  models: Record<string, CatalogModel>;
  now: number;
  /** The first card on the page: its images are the LCP, so load them first. */
  priority?: boolean;
}) {
  const covered = offer.modelIds
    .map((id) => models[id])
    .filter((m): m is CatalogModel => Boolean(m));
  if (!covered.length) return null;
  return (
    <article
      id={`offer-${offer.id}`}
      className="glass flex flex-col gap-4 rounded-lg border border-brand-orange/30 p-5"
    >
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Badge tone="orange">{offerHeadline(offer)}</Badge>
          <h3 className="mt-2 font-display text-xl font-bold">{offer.title}</h3>
        </div>
        <Countdown
          to={offer.endsAt}
          className="rounded-full bg-brand-orange/15 px-3 py-1 text-sm text-brand-orange"
        />
      </header>
      <ul className="grid gap-3 sm:grid-cols-2">
        {covered.map((m) => {
          const p = fromPrice(m, [offer], now);
          return (
            <li key={m.id}>
              <Link
                href={`/models/${m.slug}`}
                className="group flex items-center gap-3 rounded-md p-2 transition-colors hover:bg-white/5"
              >
                <div className="w-24 shrink-0">
                  <Thumb m={m} priority={priority} />
                </div>
                <div className="flex flex-col gap-1">
                  <span className="font-bold group-hover:text-brand-blue-light">{m.name}</span>
                  <span className="text-sm">
                    من{' '}
                    {p.finalCents < p.regularCents ? (
                      <s className="tabular me-1 text-ink-faint">{formatEGP(p.regularCents)}</s>
                    ) : null}
                    <span className="tabular font-bold text-success">
                      {formatEGP(p.finalCents)}
                    </span>
                  </span>
                </div>
              </Link>
            </li>
          );
        })}
      </ul>
    </article>
  );
}

export function BundleOfferCard({
  offer,
  models,
  priority = false,
}: {
  offer: BundleOffer;
  models: Record<string, CatalogModel>;
  priority?: boolean;
}) {
  const [open, setOpen] = useState(false);
  // A bundle with a model that is no longer published cannot be ordered: not shown.
  if (offer.items.some((i) => !models[i.modelId])) return null;
  const parts = bundlePartsFromCents(offer, models);
  return (
    <article
      id={`offer-${offer.id}`}
      className="glass flex flex-col gap-4 rounded-lg border border-brand-blue/40 p-5"
    >
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Badge tone="blue">باكدج</Badge>
          <h3 className="mt-2 font-display text-xl font-bold">{offer.title}</h3>
        </div>
        <Countdown
          to={offer.endsAt}
          className="rounded-full bg-brand-blue/20 px-3 py-1 text-sm text-brand-blue-light"
        />
      </header>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {offer.items.map((i) => (
          <li key={i.modelId} className="flex flex-col gap-1.5">
            <Thumb m={models[i.modelId]!} priority={priority} />
            <span className="text-sm font-bold">
              {models[i.modelId]!.name}{' '}
              <span className="tabular text-brand-orange">×{i.quantity}</span>
            </span>
          </li>
        ))}
      </ul>
      <div className="mt-auto flex flex-wrap items-end justify-between gap-3 border-t border-hairline pt-4">
        <div className="flex flex-col">
          <span className="text-sm text-ink-muted">سعر الباكدج</span>
          <span className="flex items-baseline gap-2">
            {parts !== null && parts > offer.bundlePriceCents ? (
              <s className="tabular text-ink-faint">{formatEGP(parts)}</s>
            ) : null}
            <span className="tabular font-display text-2xl font-extrabold">
              {formatEGP(offer.bundlePriceCents)}
            </span>
          </span>
          <span className="text-xs text-ink-muted">
            {offer.allowSurcharges ? 'الألوان المميزة بزيادتها' : 'شامل أي لون تختاره'}
          </span>
        </div>
        <Button onClick={() => setOpen(true)}>اختار الألوان</Button>
      </div>
      {open ? (
        <BundleSelector bundle={offer} models={models} open={open} onClose={() => setOpen(false)} />
      ) : null}
    </article>
  );
}

/**
 * One offer, shown only while it runs by the browser's clock (the page may be cached from
 * a few minutes ago). Before hydration the server's view (`now`) decides.
 */
export function OfferCard({
  offer,
  models,
  now,
  priority = false,
}: {
  offer: Offer;
  models: Record<string, CatalogModel>;
  now: number;
  priority?: boolean;
}) {
  const clientNow = useNowSecond();
  const t = clientNow ?? now;
  if (t < offer.startsAt || t >= offer.endsAt) return null;
  return offer.kind === 'discount' ? (
    <DiscountOfferCard offer={offer} models={models} now={t} priority={priority} />
  ) : (
    <BundleOfferCard offer={offer} models={models} priority={priority} />
  );
}

/** Live offers as a grid, plus the ones starting soon (they move up when they start). */
export function OffersGrid({
  offers: builtOffers,
  models: builtModels,
  now,
}: {
  offers: Offer[];
  models: Record<string, CatalogModel>;
  now: number;
}) {
  // T139 — built offers first, then the live catalog.
  const liveCatalog = useLiveCatalog();
  const offers = liveCatalog?.offers ?? builtOffers;
  const models = liveCatalog
    ? Object.fromEntries(liveCatalog.models.map((m) => [m.id, m]))
    : builtModels;
  const clientNow = useNowSecond();
  const t = clientNow ?? now;
  const live = offers
    .filter((o) => o.startsAt <= t && t < o.endsAt)
    .sort((a, b) => a.endsAt - b.endsAt);
  const soon = offers.filter((o) => o.startsAt > t).sort((a, b) => a.startsAt - b.startsAt);
  return (
    <>
      {live.length ? (
        <div className="grid gap-6 lg:grid-cols-2">
          {live.map((o, i) => (
            <OfferCard key={o.id} offer={o} models={models} now={now} priority={i < 2} />
          ))}
        </div>
      ) : (
        <div className="glass flex flex-col items-center gap-3 rounded-lg p-10 text-center">
          <span aria-hidden className="text-4xl">
            🏷️
          </span>
          <p className="font-display text-xl font-bold">مفيش عروض دلوقتي</p>
          <p className="text-ink-muted">تابعنا، العروض الجاية بتظهر هنا.</p>
          <Link
            href="/models"
            className="metal-blue mt-2 inline-flex h-11 items-center rounded-sm px-6 font-medium text-white"
          >
            شوف الموديلات
          </Link>
        </div>
      )}
      {soon.length ? (
        <section aria-labelledby="soon" className="mt-14">
          <h2 id="soon" className="mb-4 font-display text-2xl font-bold">
            قريبًا
          </h2>
          <ul className="grid gap-3 sm:grid-cols-2">
            {soon.map((o) => (
              <li
                key={o.id}
                className="glass flex items-center justify-between gap-4 rounded-md p-4"
              >
                <span className="font-bold">{o.title}</span>
                <Countdown
                  to={o.startsAt}
                  label="يبدأ بعد"
                  refreshOnEnd={false}
                  className="text-sm text-ink-muted"
                />
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}
