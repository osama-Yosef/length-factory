import type { Metadata } from 'next';

import { OrderDetail } from './order-detail';

export const metadata: Metadata = { title: 'تفاصيل الطلب', robots: { index: false } };

export default async function OrderPage({ params }: PageProps<'/orders/[id]'>) {
  const { id } = await params;
  return (
    <section className="mx-auto max-w-5xl px-4 py-10 md:px-6 md:py-14">
      <OrderDetail id={id} />
    </section>
  );
}
