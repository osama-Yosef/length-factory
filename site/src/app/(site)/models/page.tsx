import type { Metadata } from 'next';

import { getLiveOffers, getPublishedModels, renderTime } from '@/lib/catalog';
import { modelDeals } from '@/lib/offers-logic';

import { ModelsBrowser } from './models-browser';

// Offers start and end by the clock: refreshed by the `offers` tag and every 5 minutes.
export const revalidate = 300;

export const metadata: Metadata = {
  title: 'الموديلات',
  description:
    'كل موديلات أجسام مكاوي البخار: اختار التخانة ولون الجسم والكماليات وشوف السعر فوراً.',
  alternates: { canonical: '/models' },
};

export default async function ModelsPage() {
  const [models, offers] = await Promise.all([getPublishedModels(), getLiveOffers()]);
  const deals = modelDeals(models, offers, renderTime());
  return (
    <section className="mx-auto max-w-7xl px-4 py-10 md:px-6 md:py-14">
      <header className="mb-8 flex flex-col gap-3">
        <h1 className="font-display text-3xl font-extrabold md:text-5xl">
          <span className="metal-text">الموديلات</span>
        </h1>
        <p className="max-w-2xl text-ink-muted">
          اختار الموديل، وبعدين حدد التخانة ولون الجسم ولون الكماليات، والسعر بيتحسب قدامك.
        </p>
      </header>
      {/* Cards use h3: keep the heading outline h1 → h2 → h3 for screen readers. */}
      <h2 className="sr-only">كل الموديلات</h2>
      <ModelsBrowser models={models} deals={deals} />
    </section>
  );
}
