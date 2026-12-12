'use client';

import { ErrorState } from '@/components/ui/states';

/** Generic error page: no technical details reach the customer (FR-048). */
export default function GlobalError({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="flex flex-1 items-center justify-center">
      <ErrorState onRetry={reset} />
    </main>
  );
}
