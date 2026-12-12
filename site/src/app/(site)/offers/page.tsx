/**
 * T119 — All offers: discounts (old price struck through, countdown) and bundles (opened in
 * a selector for thickness/colours per model), plus the ones starting soon. The browser
 * moves offers in and out exactly on time; the page itself is refreshed by the `offers`
 * tag, the hourly `expireOffers` job, and every 5 minutes at most.
 */
import type { Metadata } from 'next';

import { OffersGrid } from '@/components/offers/OfferCards';
import { getActiveOffers, getPublishedModels, renderTime } from '@/lib/catalog';

export const revalidate = 300;

export const metadata: Metadata = {
  title: 'العروض',
  description: 'خصومات وباكدجات أجسام مكاوي البخار لفترة محدودة.',
  alternates: { canonical: '/offers' },
};

export default async function OffersPage() {
  const [models, offers] = await Promise.all([getPublishedModels(), getActiveOffers()]);
  const byId = Object.fromEntries(models.map((m) => [m.id, m]));

  return (
    <section className="mx-auto max-w-7xl px-4 py-10 md:px-6 md:py-14">
      <header className="mb-8 flex flex-col gap-3">
        <h1 className="font-display text-3xl font-extrabold md:text-5xl">
          <span className="metal-text">العروض</span>
        </h1>
        <p className="max-w-2xl text-ink-muted">
          العروض ليها مدة. لما المدة تخلص، السعر بيرجع للعادي لوحده.
        </p>
      </header>
      {/* Offer cards use h3: keep the heading outline h1 → h2 → h3. */}
      <h2 className="sr-only">العروض الشغالة</h2>
      <OffersGrid offers={offers} models={byId} now={renderTime()} />
    </section>
  );
}
