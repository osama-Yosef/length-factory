import type { Metadata } from 'next';

import { AccountView } from './account-view';

export const metadata: Metadata = { title: 'حسابي', robots: { index: false } };

export default function AccountPage() {
  return (
    <section className="mx-auto max-w-5xl px-4 py-10 md:px-6 md:py-14">
      <h1 className="mb-8 font-display text-3xl font-extrabold md:text-4xl">
        <span className="metal-text">حسابي</span>
      </h1>
      <AccountView />
    </section>
  );
}
