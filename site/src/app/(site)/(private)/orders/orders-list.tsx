'use client';

/**
 * T093 — The customer's orders, live (FR-041): newest first, status filter chips, and a
 * status badge that animates when the factory moves the order to the next step.
 */
import { formatEGP } from '@lf/shared';
import { AnimatePresence, motion } from 'motion/react';
import Link from 'next/link';
import { useState } from 'react';

import { useReducedMotionSafe } from '@/components/motion';
import { StatusBadge } from '@/components/orders/StatusBadge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorState } from '@/components/ui/states';
import { cn } from '@/lib/cn';
import {
  filterOrders,
  formatOrderDate,
  ORDERS_PAGE_SIZE,
  STATUS_FILTERS,
  useMyOrders,
  type StatusFilterId,
} from '@/lib/orders';
import { useRequireCustomer } from '@/lib/session';

export function OrdersList() {
  const session = useRequireCustomer();
  const uid = session.status === 'signed-in' ? session.user.uid : undefined;
  const [max, setMax] = useState(ORDERS_PAGE_SIZE);
  const [filter, setFilter] = useState<StatusFilterId>('all');
  const live = useMyOrders(uid, max);
  const { reduce } = useReducedMotionSafe();

  if (live.status === 'error')
    return <ErrorState message="مقدرناش نجيب طلباتك دلوقتي." onRetry={() => location.reload()} />;
  if (live.status === 'loading') return <ListSkeleton />;

  const { orders, hasMore } = live.data;
  if (orders.length === 0) {
    return (
      <EmptyState
        icon="📦"
        title="لسه معملتش أي طلب"
        description="اختار الموديلات اللي محتاجها وابعت طلبك، وتابع تصنيعه من هنا خطوة بخطوة."
        action={
          <Link
            href="/models"
            className="metal-blue inline-flex h-11 items-center rounded-sm px-6 font-medium text-white"
          >
            شوف الموديلات
          </Link>
        }
      />
    );
  }

  const shown = filterOrders(orders, filter);

  return (
    <div className="flex flex-col gap-6">
      {live.fromCache ? (
        <p role="status" className="rounded-sm bg-warning/10 px-4 py-2 text-sm text-warning">
          إنت مش متصل دلوقتي، وده آخر وضع شفناه لطلباتك.
        </p>
      ) : null}

      <div
        role="radiogroup"
        aria-label="فلترة حسب الحالة"
        className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1"
      >
        {STATUS_FILTERS.map((f) => {
          const count = filterOrders(orders, f.id).length;
          const active = f.id === filter;
          return (
            <button
              key={f.id}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => setFilter(f.id)}
              className={cn(
                'shrink-0 rounded-full border px-4 py-1.5 text-sm transition-colors',
                active
                  ? 'border-brand-blue bg-brand-blue/20 text-ink'
                  : 'border-hairline text-ink-muted hover:bg-white/5',
              )}
            >
              {f.label}
              <span className="tabular ms-1.5 text-xs opacity-70">{count}</span>
            </button>
          );
        })}
      </div>

      {shown.length === 0 ? (
        <p className="py-10 text-center text-ink-muted">مفيش طلبات بالحالة دي.</p>
      ) : (
        <ul className="flex flex-col gap-3">
          <AnimatePresence initial={false}>
            {shown.map((o) => {
              const pieces = o.lines.reduce((n, l) => n + l.quantity, 0);
              return (
                <motion.li
                  key={o.id}
                  layout={!reduce}
                  initial={reduce ? false : { opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={reduce ? undefined : { opacity: 0 }}
                >
                  <Link
                    href={`/orders/view?id=${encodeURIComponent(o.id)}`}
                    className="glass flex flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-[16px] p-5 transition-colors hover:bg-white/5"
                  >
                    <div className="min-w-0">
                      <p className="font-bold tabular" dir="ltr">
                        {o.orderNumber || 'طلب جديد'}
                      </p>
                      <p className="mt-1 text-sm text-ink-muted">
                        {formatOrderDate(o.createdAt)} · {pieces} قطعة
                      </p>
                    </div>
                    <div className="flex items-center gap-4">
                      <StatusBadge order={o} />
                      <span className="tabular font-bold">
                        {o.isEstimate ? '≈ ' : ''}
                        {formatEGP(o.totalCents)}
                      </span>
                      <span aria-hidden className="text-ink-muted">
                        ‹
                      </span>
                    </div>
                  </Link>
                </motion.li>
              );
            })}
          </AnimatePresence>
        </ul>
      )}

      {hasMore ? (
        <div className="flex justify-center">
          <Button variant="secondary" onClick={() => setMax((m) => m + ORDERS_PAGE_SIZE)}>
            عرض طلبات أقدم
          </Button>
        </div>
      ) : null}
    </div>
  );
}

function ListSkeleton() {
  return (
    <div className="flex flex-col gap-3" aria-busy="true" aria-label="بيتم تحميل الطلبات">
      {[0, 1, 2].map((i) => (
        <Skeleton key={i} className="h-20 rounded-[16px]" />
      ))}
    </div>
  );
}
