import Link from 'next/link';

export function Footer() {
  return (
    <footer className="mt-auto border-t border-hairline">
      <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-10 text-sm text-ink-muted md:flex-row md:items-center md:justify-between md:px-6">
        <div>
          <p className="font-display text-base font-bold text-ink">لينث فاكتوري</p>
          <p className="mt-1">أجسام مكاوي البخار، تصنيع مصري بالمقاس واللون اللي تختاره.</p>
        </div>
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
