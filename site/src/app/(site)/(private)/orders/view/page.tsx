import type { Metadata } from 'next';
import { Suspense } from 'react';

import { OrderDetail } from './order-detail';

export const metadata: Metadata = { title: 'تفاصيل الطلب', robots: { index: false } };

/** T139 — static export: the order id travels in `?id=` (order ids are private, never built). */
export default function OrderPage() {
  return (
    <section className="mx-auto max-w-5xl px-4 py-10 md:px-6 md:py-14">
      <Suspense>
        <OrderDetail />
      </Suspense>
    </section>
  );
}
