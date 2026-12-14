import Link from 'next/link';

import { BrandMark, BrandName } from '@/components/brand/brand';
import { ContactLinks } from '@/components/layout/contact-links';

export function Footer() {
  return (
    <footer className="mt-auto border-t border-hairline">
      <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-10 text-sm text-ink-muted md:flex-row md:items-center md:justify-between md:px-6">
        <div>
          <div className="flex items-center gap-2.5">
            <BrandMark size={40} />
            <BrandName />
          </div>
          <p className="mt-3">أجسام مكاوي البخار، تصنيع مصري بالمقاس واللون اللي تختاره.</p>
        </div>
        <address className="not-italic">
          <h2 className="mb-2 font-semibold text-ink">كلّمنا</h2>
          <ContactLinks />
        </address>
        <nav aria-label="روابط الموقع">
          <ul className="flex flex-wrap gap-x-6 gap-y-2">
            <li>
              <Link href="/models" className="hover:text-ink">
                الموديلات
              </Link>
            </li>
            <li>
              <Link href="/offers" className="hover:text-ink">
                العروض
              </Link>
            </li>
            <li>
              <Link href="/privacy" className="hover:text-ink">
                الخصوصية
              </Link>
            </li>
          </ul>
        </nav>
      </div>
    </footer>
  );
}
