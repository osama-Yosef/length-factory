import Link from 'next/link';

import { LateModelPage } from '@/components/catalog/LateModelPage';

export default function NotFound() {
  return (
    <LateModelPage
      notFound={
        <main className="flex flex-1 flex-col items-center justify-center gap-4 px-6 py-24 text-center">
          <p className="font-display text-6xl font-extrabold metal-text">404</p>
          <h1 className="text-2xl font-bold">الصفحة دي مش موجودة</h1>
          <Link href="/" className="text-brand-blue-light hover:underline">
            ارجع للرئيسية
          </Link>
        </main>
      }
    />
  );
}
