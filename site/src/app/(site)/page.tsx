/**
 * T070 — Home: animated hero (metal sweep + the product cycling through colours),
 * the current delivery estimate, featured models and offers. Static, refreshed by tags.
 */
import Link from 'next/link';

import { HeroPreview } from '@/components/model-preview/HeroPreview';
import { ModelCard } from '@/components/model-preview/ModelCard';
import { Reveal } from '@/components/motion';
import { OfferCard } from '@/components/offers/OfferCards';
import {
  getDeliveryEstimateDays,
  getLiveOffers,
  getPublishedModels,
  renderTime,
} from '@/lib/catalog';
import { modelDeals } from '@/lib/offers-logic';

export const revalidate = 300;

const STEPS = [
  { n: '١', title: 'اختار الموديل', text: 'كل موديل بتخاناته وألوانه.' },
  { n: '٢', title: 'لوّن على مزاجك', text: 'لون للجسم ولون للكماليات، والصورة بتتلوّن قدامك.' },
  { n: '٣', title: 'أكّد واستلم', text: 'السعر والإجمالي وميعاد التسليم واضحين قبل ما تأكد.' },
];

export default async function HomePage() {
  const [models, days, liveOffers] = await Promise.all([
    getPublishedModels(),
    getDeliveryEstimateDays(),
    getLiveOffers(),
  ]);
  const hero = models[0];
  const featured = models.slice(0, 3);
  const now = renderTime();
  const byId = Object.fromEntries(models.map((m) => [m.id, m]));
  const deals = modelDeals(models, liveOffers, now);
  const shownOffers = liveOffers.slice(0, 2);

  return (
    <>
      <section className="mx-auto grid max-w-7xl items-center gap-10 px-4 py-16 md:px-6 md:py-24 lg:grid-cols-2">
        <Reveal className="flex flex-col items-start gap-6">
          <p className="text-sm font-medium tracking-wide text-brand-orange">مباشرة من المصنع</p>
          <h1 className="text-4xl font-extrabold leading-tight md:text-6xl">
            <span className="metal-sweep">أجسام مكاوي البخار</span>
            <br />
            بالتخانة واللون اللي تختاره
          </h1>
          <p className="max-w-xl text-lg text-ink-muted">
            اختار الموديل، والتخانة، ولون الجسم والكماليات، وشوف السعر والإجمالي وميعاد التسليم قبل
            ما تأكد.
          </p>
          <div className="flex flex-wrap items-center gap-4">
            <Link
              href="/models"
              className="metal-blue inline-flex h-14 items-center rounded-sm px-8 text-lg font-medium text-white"
            >
              شوف الموديلات
            </Link>
            <span className="glass inline-flex h-14 items-center gap-2 rounded-sm px-5 text-sm">
              <span aria-hidden className="size-2 animate-pulse rounded-full bg-success" />
              التسليم دلوقتي خلال <strong className="tabular text-ink">{days}</strong> أيام شغل
            </span>
          </div>
        </Reveal>
        {hero ? (
          <div className="relative">
            <div
              aria-hidden
              className="absolute inset-x-10 top-10 -z-10 h-2/3 rounded-full bg-brand-blue/20 blur-3xl"
            />
            <HeroPreview model={hero} />
          </div>
        ) : null}
      </section>

      <section aria-labelledby="how" className="mx-auto max-w-7xl px-4 pb-16 md:px-6">
        <h2 id="how" className="sr-only">
          إزاي تطلب
        </h2>
        <Reveal className="grid gap-4 md:grid-cols-3">
          {STEPS.map((s) => (
            <div key={s.n} className="glass flex h-full gap-4 rounded-md p-5">
              <span className="metal-blue grid size-10 shrink-0 place-items-center rounded-sm font-display text-lg font-bold text-white">
                {s.n}
              </span>
              <div>
                <h3 className="font-bold">{s.title}</h3>
                <p className="mt-1 text-sm text-ink-muted">{s.text}</p>
              </div>
            </div>
          ))}
        </Reveal>
      </section>

      {liveOffers.length ? (
        <section aria-labelledby="offers" className="mx-auto max-w-7xl px-4 pb-16 md:px-6">
          <div className="mb-6 flex items-end justify-between">
            <h2 id="offers" className="font-display text-2xl font-bold md:text-3xl">
              عروض شغالة دلوقتي
            </h2>
            <Link href="/offers" className="text-sm font-medium text-brand-orange hover:underline">
              {liveOffers.length > shownOffers.length
                ? `كل العروض (${liveOffers.length}) ←`
                : 'صفحة العروض ←'}
            </Link>
          </div>
          <Reveal className="grid gap-6 lg:grid-cols-2">
            {shownOffers.map((o) => (
              <OfferCard key={o.id} offer={o} models={byId} now={now} />
            ))}
          </Reveal>
        </section>
      ) : null}

      {featured.length ? (
        <section aria-labelledby="featured" className="mx-auto max-w-7xl px-4 pb-24 md:px-6">
          <div className="mb-6 flex items-end justify-between">
            <h2 id="featured" className="font-display text-2xl font-bold md:text-3xl">
              موديلات مختارة
            </h2>
            <Link href="/models" className="text-sm text-brand-blue-light hover:underline">
              كل الموديلات
            </Link>
          </div>
          <Reveal className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {featured.map((m) => (
              <ModelCard key={m.id} model={m} deal={deals[m.id]} />
            ))}
          </Reveal>
        </section>
      ) : null}
    </>
  );
}
