'use client';

/**
 * T094 — One order, live (FR-041): its lines with the chosen options, totals, the delivery
 * estimate, and an animated timeline from "sent" to "delivered" with the time of each
 * step. A rejected or cancelled order shows the reason.
 */
import { formatEGP } from '@lf/shared';
import { motion } from 'motion/react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';

import { useReducedMotionSafe } from '@/components/motion';
import { OrderLineView } from '@/components/orders/OrderLineView';
import { StatusBadge } from '@/components/orders/StatusBadge';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorState } from '@/components/ui/states';
import { cn } from '@/lib/cn';
import {
  formatOrderDate,
  orderTimeline,
  useOrder,
  type CustomerOrder,
  type TimelineStep,
} from '@/lib/orders';
import { useRequireCustomer } from '@/lib/session';

export function OrderDetail() {
  const id = useSearchParams().get('id') ?? '';
  const session = useRequireCustomer();
  const live = useOrder(id, session.status === 'signed-in');

  if (live.status === 'error')
    return <ErrorState message="مقدرناش نجيب الطلب دلوقتي." onRetry={() => location.reload()} />;
  if (live.status === 'loading') return <DetailSkeleton />;
  if (!live.data) {
    return (
      <EmptyState
        icon="🔍"
        title="الطلب ده مش موجود"
        description="ممكن يكون الرابط غلط، أو الطلب مش على حسابك."
        action={
          <Link
            href="/orders"
            className="metal-blue inline-flex h-11 items-center rounded-sm px-6 font-medium text-white"
          >
            طلباتي
          </Link>
        }
      />
    );
  }

  const order = live.data;
  const closed = order.status === 'rejected' || order.status === 'cancelled';
  const reason = order.status === 'rejected' ? order.rejectionReason : order.cancelReason;

  return (
    <div className="flex flex-col gap-8">
      <div>
        <Link href="/orders" className="text-sm text-ink-muted hover:text-ink">
          › طلباتي
        </Link>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-4">
          <h1 className="font-display text-3xl font-extrabold md:text-4xl">
            {order.orderNumber ? (
              <span className="metal-text tabular" dir="ltr">
                {order.orderNumber}
              </span>
            ) : (
              <span className="metal-text">طلب جديد</span>
            )}
          </h1>
          <StatusBadge order={order} />
        </div>
        <p className="mt-2 text-ink-muted">اتبعت {formatOrderDate(order.createdAt, true)}</p>
      </div>

      {live.fromCache ? (
        <p role="status" className="rounded-sm bg-warning/10 px-4 py-2 text-sm text-warning">
          إنت مش متصل دلوقتي، وده آخر وضع شفناه للطلب.
        </p>
      ) : null}

      {closed ? (
        <div role="note" className="rounded-[16px] border border-danger/40 bg-danger/10 p-5">
          <p className="font-bold text-danger">
            {order.status === 'rejected' ? 'المصنع رفض الطلب ده' : 'الطلب ده اتلغى'}
          </p>
          {reason ? <p className="mt-2">السبب: {reason}</p> : null}
          {order.status === 'cancelled' ? (
            <p className="mt-2 text-sm text-ink-muted">لو كان اتحسب عليك، المبلغ اترجع لحسابك.</p>
          ) : null}
        </div>
      ) : null}

      <div className="grid gap-8 lg:grid-cols-[1fr_340px]">
        <div className="flex flex-col gap-8">
          <section className="glass rounded-[16px] px-5" aria-labelledby="lines-h">
            <h2 id="lines-h" className="sr-only">
              الأصناف
            </h2>
            <ul className="divide-y divide-hairline">
              {order.lines.map((l) => (
                <OrderLineView key={l.lineId} line={l} />
              ))}
            </ul>
          </section>
          {order.customerNote ? (
            <section className="glass rounded-[16px] p-5">
              <h2 className="mb-2 font-bold">ملاحظتك على الطلب</h2>
              <p className="whitespace-pre-line text-ink-muted">{order.customerNote}</p>
            </section>
          ) : null}
        </div>

        <aside className="flex flex-col gap-6">
          <Totals order={order} />
          <section className="glass rounded-[16px] p-5" aria-labelledby="tl-h">
            <h2 id="tl-h" className="mb-4 font-bold">
              مراحل الطلب
            </h2>
            <Timeline steps={orderTimeline(order)} />
          </section>
        </aside>
      </div>
    </div>
  );
}

function Totals({ order }: { order: CustomerOrder }) {
  const open = order.status === 'awaiting_approval' || order.status === 'in_production';
  return (
    <section className="glass rounded-[16px] p-5" aria-labelledby="totals-h">
      <h2 id="totals-h" className="sr-only">
        الإجمالي
      </h2>
      <dl className="flex flex-col gap-2 text-sm">
        {order.discountCents > 0 ? (
          <>
            <Row label="قبل الخصم" value={formatEGP(order.subtotalCents)} />
            <Row
              label="الخصم"
              value={`− ${formatEGP(order.discountCents)}`}
              className="text-success"
            />
          </>
        ) : null}
        <div className="mt-1 flex items-baseline justify-between border-t border-hairline pt-3">
          <dt className="font-bold">{order.isEstimate ? 'الإجمالي التقديري' : 'الإجمالي'}</dt>
          <dd className="tabular text-2xl font-extrabold">{formatEGP(order.totalCents)}</dd>
        </div>
      </dl>
      {order.isEstimate && order.status === 'awaiting_approval' ? (
        <p className="mt-3 text-xs text-ink-muted">
          ده السعر اللي ظهر لك وقت الطلب. المصنع بيأكد السعر النهائي لما يوافق، وبيظهر هنا.
        </p>
      ) : null}
      {open && order.estimatedReadyDate ? (
        <p className="mt-4 rounded-sm bg-brand-blue/10 px-3 py-2 text-sm">
          🚚 متوقع يجهز حوالي{' '}
          <strong>
            {new Intl.DateTimeFormat('ar-EG', {
              weekday: 'long',
              day: 'numeric',
              month: 'long',
              timeZone: 'Africa/Cairo',
            }).format(order.estimatedReadyDate)}
          </strong>
          {order.estimatedDays ? (
            <span className="text-ink-muted"> ({order.estimatedDays} أيام شغل)</span>
          ) : null}
        </p>
      ) : null}
    </section>
  );
}

function Row({ label, value, className }: { label: string; value: string; className?: string }) {
  return (
    <div className={cn('flex justify-between', className)}>
      <dt className="text-ink-muted">{label}</dt>
      <dd className="tabular">{value}</dd>
    </div>
  );
}

const DOT: Record<TimelineStep['state'], string> = {
  done: 'bg-success border-success',
  current: 'bg-brand-blue border-brand-blue-light',
  upcoming: 'bg-graphite-800 border-hairline',
  stopped: 'bg-danger border-danger',
};

function Timeline({ steps }: { steps: TimelineStep[] }) {
  const { reduce } = useReducedMotionSafe();
  return (
    <ol className="relative flex flex-col">
      {steps.map((s, i) => {
        const last = i === steps.length - 1;
        return (
          <li
            key={s.key}
            className="relative flex gap-3 pb-5 last:pb-0"
            aria-current={s.state === 'current' ? 'step' : undefined}
          >
            {!last ? (
              <span
                aria-hidden
                className="absolute start-[9px] top-5 h-[calc(100%-12px)] w-0.5 overflow-hidden bg-hairline"
              >
                <motion.span
                  className="block w-full bg-success"
                  initial={false}
                  animate={{
                    height:
                      s.state === 'done' && steps[i + 1]!.state !== 'upcoming' ? '100%' : '0%',
                  }}
                  transition={reduce ? { duration: 0 } : { duration: 0.6, ease: 'easeOut' }}
                />
              </span>
            ) : null}
            <motion.span
              aria-hidden
              className={cn(
                'relative z-10 mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border-2 text-[10px] text-white',
                DOT[s.state],
              )}
              initial={false}
              animate={s.state === 'current' && !reduce ? { scale: [1, 1.18, 1] } : { scale: 1 }}
              transition={
                s.state === 'current' ? { duration: 1.6, repeat: Infinity } : { duration: 0.3 }
              }
            >
              {s.state === 'done' ? '✓' : s.state === 'stopped' ? '✕' : ''}
            </motion.span>
            <div>
              <p
                className={cn(
                  'font-medium',
                  s.state === 'upcoming' && 'text-ink-muted',
                  s.state === 'stopped' && 'text-danger',
                )}
              >
                {s.label}
              </p>
              {s.at ? (
                <p className="text-xs text-ink-muted">{formatOrderDate(s.at, true)}</p>
              ) : null}
              <span className="sr-only">
                {s.state === 'done'
                  ? 'خلصت'
                  : s.state === 'current'
                    ? 'دلوقتي'
                    : s.state === 'stopped'
                      ? 'اتوقف'
                      : 'لسه'}
              </span>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

function DetailSkeleton() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true" aria-label="بيتم تحميل الطلب">
      <Skeleton className="h-10 w-48" />
      <div className="grid gap-8 lg:grid-cols-[1fr_340px]">
        <Skeleton className="h-64 rounded-[16px]" />
        <Skeleton className="h-64 rounded-[16px]" />
      </div>
    </div>
  );
}
