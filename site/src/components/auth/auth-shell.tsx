import type { ReactNode } from 'react';

import { BrandMark } from '@/components/brand/brand';
import { Skeleton } from '@/components/ui/skeleton';

/** Centered glass card with a soft brand glow, used by login / register / reset. */
export function AuthShell({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
}) {
  return (
    <section className="relative mx-auto flex min-h-[calc(100dvh-10rem)] w-full max-w-md flex-col justify-center px-4 py-12">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-10 -z-10 mx-auto h-64 w-64 rounded-full bg-brand-blue/25 blur-3xl"
      />
      <div className="mb-5 flex justify-center">
        <BrandMark size={64} />
      </div>
      <div className="glass rounded-lg p-6 shadow-[0_30px_80px_-40px_var(--shadow-strong)] sm:p-8">
        <h1 className="font-display text-2xl font-extrabold">
          <span className="metal-text">{title}</span>
        </h1>
        {subtitle ? <p className="mt-2 text-sm text-ink-muted">{subtitle}</p> : null}
        <div className="mt-6">{children}</div>
      </div>
    </section>
  );
}

export function AuthFormSkeleton({ fields = 2 }: { fields?: number }) {
  return (
    <div className="flex flex-col gap-5" aria-hidden>
      {Array.from({ length: fields }, (_, i) => (
        <div key={i} className="flex flex-col gap-2">
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-12 w-full" />
        </div>
      ))}
      <Skeleton className="h-11 w-full" />
    </div>
  );
}
