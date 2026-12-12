import type { Metadata } from 'next';

import { OrdersList } from './orders-list';

export const metadata: Metadata = { title: 'طلباتي', robots: { index: false } };

export default function OrdersPage() {
  return (
    <section className="mx-auto max-w-5xl px-4 py-10 md:px-6 md:py-14">
      <h1 className="mb-8 font-display text-3xl font-extrabold md:text-4xl">
        <span className="metal-text">طلباتي</span>
      </h1>
      <OrdersList />
    </section>
  );
}
