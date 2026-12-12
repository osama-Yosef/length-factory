'use client';

import { useSyncExternalStore, type ReactNode } from 'react';

import { Button } from './button';

export function EmptyState({
  title,
  description,
  action,
  icon,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
  icon?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-3 px-6 py-16 text-center">
      {icon ? <div className="mb-2 text-5xl text-steel-500">{icon}</div> : null}
      <h2 className="text-xl font-bold text-ink">{title}</h2>
      {description ? <p className="max-w-sm text-ink-muted">{description}</p> : null}
      {action ? <div className="mt-3">{action}</div> : null}
    </div>
  );
}

/** Generic error: never shows technical details to the customer (FR-048). */
export function ErrorState({
  message = 'حصلت مشكلة وإحنا بنحمّل الصفحة.',
  onRetry,
}: {
  message?: string;
  onRetry?: () => void;
}) {
  return (
    <div role="alert" className="flex flex-col items-center gap-3 px-6 py-16 text-center">
      <div aria-hidden className="text-4xl">
        ⚠️
      </div>
      <p className="text-ink-muted">{message}</p>
      {onRetry ? (
        <Button variant="secondary" onClick={onRetry}>
          حاول تاني
        </Button>
      ) : null}
    </div>
  );
}

function subscribe(cb: () => void) {
  window.addEventListener('online', cb);
  window.addEventListener('offline', cb);
  return () => {
    window.removeEventListener('online', cb);
    window.removeEventListener('offline', cb);
  };
}

export function useIsOnline(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => navigator.onLine,
    () => true,
  );
}

export function OfflineBanner() {
  const online = useIsOnline();
  if (online) return null;
  return (
    <div
      role="status"
      className="sticky top-0 z-50 bg-warning/90 px-4 py-2 text-center text-sm font-medium text-graphite-950"
    >
      مفيش اتصال بالإنترنت. هنكمّل أول ما النت يرجع، والسلة محفوظة.
    </div>
  );
}
