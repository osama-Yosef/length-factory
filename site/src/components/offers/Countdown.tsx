'use client';

/**
 * T119 — Live countdown to an offer's end (or start). When it reaches zero the page is
 * refreshed, so the offer disappears (or appears) without a manual reload. The server
 * re-checks dates on every order anyway.
 */
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

import { formatCountdown } from '@/lib/offers-logic';

import { useNowSecond } from './use-now';

export function Countdown({
  to,
  label = 'فاضل',
  refreshOnEnd = true,
  className,
}: {
  to: number;
  label?: string;
  refreshOnEnd?: boolean;
  className?: string;
}) {
  const router = useRouter();
  // null on the server and during hydration (no mismatch), then the current second.
  const now = useNowSecond();

  const left = now === null ? null : formatCountdown(to - now);
  useEffect(() => {
    if (now !== null && left === null && refreshOnEnd) router.refresh();
  }, [now, left, refreshOnEnd, router]);

  if (now !== null && left === null) return null;
  return (
    <span className={className} role="timer" aria-live="off">
      {label} <span className="tabular font-bold">{left ?? '…'}</span>
    </span>
  );
}
