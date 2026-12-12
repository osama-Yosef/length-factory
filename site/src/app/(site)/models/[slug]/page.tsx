/**
 * T068 / T139 — Model page, built for every published model (static export). Prices and
 * options switch to the live catalog in the browser (ModelConfigurator).
 */
import { formatEGP, type BundleOffer } from '@lf/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';

import {
  discountOffersFor,
  getActiveOffers,
  getDeliveryEstimateDays,
  getModelBySlug,
  getPublishedModels,
  renderTime,
} from '@/lib/catalog';

import { ModelConfigurator } from './model-configurator';

// Static export: every published model is built; a newer one is shown by not-found.tsx
// from the live catalog until the next build.
export const dynamicParams = false;

export async function generateStaticParams() {
  const slugs = (await getPublishedModels()).map((m) => ({ slug: m.slug }));
  // A static export needs at least one page; an empty shop builds a "not found" one.
  return slugs.length ? slugs : [{ slug: 'none' }];
}

export async function generateMetadata({ params }: PageProps<'/models/[slug]'>): Promise<Metadata> {
  const { slug } = await params;
  const model = await getModelBySlug(slug);
  if (!model) return { title: 'الموديل مش موجود' };
  const description = `${model.name}: ${model.description}`.slice(0, 160);
  return {
    title: model.name,
    description,
    alternates: { canonical: `/models/${model.slug}` },
    openGraph: { title: model.name, description, type: 'website', locale: 'ar_EG' },
  };
}

export default async function ModelPage({ params }: PageProps<'/models/[slug]'>) {
  const { slug } = await params;
  const [model, offers, days] = await Promise.all([
    getModelBySlug(slug),
    getActiveOffers(),
    getDeliveryEstimateDays(),
  ]);
  if (!model) notFound();
  const modelOffers = discountOffersFor(offers, model.id);
  const now = renderTime();
  const bundles = offers.filter(
    (o): o is BundleOffer =>
      o.kind === 'bundle' &&
      o.startsAt <= now &&
      now < o.endsAt &&
      o.items.some((i) => i.modelId === model.id),
  );

  return (
    <article className="mx-auto max-w-7xl px-4 py-8 md:px-6 md:py-12">
      <nav aria-label="مسار الصفحة" className="mb-6 text-sm text-ink-muted">
        <Link href="/models" className="hover:text-ink">
          الموديلات
        </Link>
        <span aria-hidden className="mx-2">
          ‹
        </span>
        <span className="text-ink">{model.name}</span>
      </nav>

      <header className="mb-8 flex flex-col gap-3">
        <p className="text-sm font-medium text-brand-orange">{model.type}</p>
        <h1 className="font-display text-3xl font-extrabold md:text-5xl">
          <span className="metal-text">{model.name}</span>
        </h1>
        <p className="max-w-2xl text-ink-muted">{model.description}</p>
        <div className="flex flex-wrap gap-2 text-sm">
          <span className="glass rounded-full px-3 py-1">
            يبدأ من {formatEGP(model.fromPriceCents)}
          </span>
          <span className="glass rounded-full px-3 py-1">التسليم خلال {days} أيام شغل تقريباً</span>
          {modelOffers.length ? (
            <span className="rounded-full bg-success/15 px-3 py-1 text-success">
              عليه عرض دلوقتي
            </span>
          ) : null}
        </div>
      </header>

      <ModelConfigurator model={model} offers={modelOffers} />

      {bundles.length ? (
        <section aria-labelledby="in-bundles" className="mt-12">
          <h2 id="in-bundles" className="mb-4 font-display text-2xl font-bold">
            الموديل ده جوه باكدج
          </h2>
          <ul className="grid gap-3 sm:grid-cols-2">
            {bundles.map((o) => (
              <li key={o.id}>
                <Link
                  href={`/offers#offer-${o.id}`}
                  className="glass flex items-center justify-between gap-4 rounded-md p-4 hover:border-brand-blue-light"
                >
                  <span className="font-bold">{o.title}</span>
                  <span className="tabular text-brand-blue-light">
                    {formatEGP(o.bundlePriceCents)} ←
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </article>
  );
}
