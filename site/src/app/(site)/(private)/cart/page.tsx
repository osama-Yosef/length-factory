import type { Metadata } from 'next';

import { CartView } from './cart-view';

export const metadata: Metadata = { title: 'السلة', robots: { index: false } };

export default function CartPage() {
  return (
    <section className="mx-auto max-w-7xl px-4 py-10 md:px-6 md:py-14">
      <h1 className="mb-8 font-display text-3xl font-extrabold md:text-4xl">
        <span className="metal-text">السلة</span>
      </h1>
      <CartView />
    </section>
  );
}
