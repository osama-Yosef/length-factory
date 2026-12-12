'use client';

/**
 * T074 — Order confirmation.
 *  - One idempotency key per attempt: a retry after a network error reuses it, so a double
 *    click or a flaky connection can never create two orders (FR-017).
 *  - The page sends the total it showed; if the server's price differs (PRICE_CHANGED) the
 *    customer sees the new total and confirms again.
 *  - Success: order number + ready date; new customers see "بانتظار موافقة المصنع".
 */
import { formatEGP } from '@lf/shared';
import { AnimatePresence, motion } from 'motion/react';
import Link from 'next/link';
import { useRef, useState } from 'react';

import { useReducedMotionSafe } from '@/components/motion';
import { Button } from '@/components/ui/button';
import { callFn, toAppError } from '@/lib/firebase';

import { formatReadyDate } from './use-priced-cart';

export interface PlaceOrderResult {
  orderId: string;
  orderNumber: string;
  status: 'in_production' | 'awaiting_approval';
  totalCents: number;
  estimatedDays: number;
  estimatedReadyDate: string;
}

type State =
  | { kind: 'idle' }
  | { kind: 'pending' }
  | { kind: 'price-changed'; totalCents: number }
  | { kind: 'error'; message: string };

export function ConfirmOrder({
  totalCents,
  disabled,
  onPriceChanged,
  onPlaced,
}: {
  totalCents: number;
  disabled: boolean;
  /** the page shows <OrderPlaced> (the server empties the cart right after) */
  onPlaced: (result: PlaceOrderResult) => void;
  /** refresh the cart prices after the server reported new ones */
  onPriceChanged: () => void;
}) {
  const [state, setState] = useState<State>({ kind: 'idle' });
  const [note, setNote] = useState('');
  const keyRef = useRef<string | null>(null);
  const expectedRef = useRef<number>(totalCents);

  async function confirm(expected: number) {
    if (state.kind === 'pending') return;
    keyRef.current ??= crypto.randomUUID();
    expectedRef.current = expected;
    setState({ kind: 'pending' });
    try {
      const result = await callFn<object, PlaceOrderResult>('placeOrder', {
        idempotencyKey: keyRef.current,
        expectedTotalCents: expected,
        ...(note.trim() ? { customerNote: note.trim() } : {}),
      });
      keyRef.current = null;
      setState({ kind: 'idle' });
      onPlaced(result);
    } catch (err) {
      const e = toAppError(err);
      if (e.reason === 'PRICE_CHANGED') {
        keyRef.current = null; // a new confirmation is a new attempt
        setState({ kind: 'price-changed', totalCents: Number(e.details.totalCents) });
        onPriceChanged();
      } else {
        // NETWORK / INTERNAL: keep the key, so "حاول تاني" cannot create a second order.
        if (e.reason !== 'NETWORK' && e.reason !== 'INTERNAL') keyRef.current = null;
        setState({ kind: 'error', message: e.message });
      }
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <label htmlFor="order-note" className="text-sm font-medium text-ink-muted">
          ملاحظة للمصنع على الطلب كله (اختياري)
        </label>
        <textarea
          id="order-note"
          rows={2}
          maxLength={1000}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          className="rounded-sm border border-hairline bg-graphite-900/80 px-4 py-3 placeholder:text-ink-faint focus:border-brand-blue-light focus:outline-none"
          placeholder="مثلاً: التسليم في الورشة الصبح"
        />
      </div>

      <AnimatePresence>
        {state.kind === 'price-changed' ? (
          <motion.div
            role="alert"
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="rounded-sm border border-warning/40 bg-warning/10 px-4 py-3 text-sm"
          >
            الأسعار اتغيّرت من وقت ما ضفت الأصناف. الإجمالي الجديد{' '}
            <strong className="tabular">{formatEGP(state.totalCents)}</strong>. راجع السلة وأكّد
            تاني.
          </motion.div>
        ) : null}
        {state.kind === 'error' ? (
          <motion.p
            role="alert"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="rounded-sm border border-danger/40 bg-danger/10 px-4 py-3 text-sm text-danger"
          >
            {state.message}
          </motion.p>
        ) : null}
      </AnimatePresence>

      <Button
        size="lg"
        loading={state.kind === 'pending'}
        disabled={disabled}
        onClick={() => confirm(state.kind === 'price-changed' ? state.totalCents : totalCents)}
      >
        {state.kind === 'price-changed'
          ? `أكّد بالسعر الجديد ${formatEGP(state.totalCents)}`
          : state.kind === 'error'
            ? 'حاول تاني'
            : 'أكّد الطلب'}
      </Button>
    </div>
  );
}

export function OrderPlaced({ result }: { result: PlaceOrderResult }) {
  const { reduce } = useReducedMotionSafe();
  const waiting = result.status === 'awaiting_approval';
  return (
    <motion.div
      role="status"
      initial={reduce ? false : { opacity: 0, scale: 0.94 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ type: 'spring', stiffness: 260, damping: 22 }}
      className="flex flex-col items-center gap-4 rounded-md border border-success/30 bg-success/10 p-6 text-center"
    >
      <motion.svg viewBox="0 0 52 52" className="size-16 text-success" aria-hidden>
        <motion.circle
          cx="26"
          cy="26"
          r="24"
          fill="none"
          stroke="currentColor"
          strokeWidth="3"
          initial={reduce ? false : { pathLength: 0 }}
          animate={{ pathLength: 1 }}
          transition={{ duration: 0.5 }}
        />
        <motion.path
          d="M15 27l7 7 15-16"
          fill="none"
          stroke="currentColor"
          strokeWidth="4"
          strokeLinecap="round"
          strokeLinejoin="round"
          initial={reduce ? false : { pathLength: 0 }}
          animate={{ pathLength: 1 }}
          transition={{ duration: 0.35, delay: 0.4 }}
        />
      </motion.svg>
      <h2 className="font-display text-2xl font-bold">
        {waiting ? 'طلبك وصل، وبانتظار موافقة المصنع' : 'طلبك اتأكد ودخل التصنيع'}
      </h2>
      <p className="text-ink-muted">
        رقم الطلب <strong className="tabular text-ink">{result.orderNumber}</strong> · الإجمالي{' '}
        <strong className="tabular text-ink">{formatEGP(result.totalCents)}</strong>
      </p>
      {waiting ? (
        <p className="max-w-md text-sm text-ink-muted">
          ده أول طلب ليك، فالمصنع هيراجعه ويأكده الأول. هتلاقي حالته في صفحة طلباتي.
        </p>
      ) : (
        <p className="text-sm text-ink-muted">
          الاستلام المتوقع:{' '}
          <strong className="text-ink">{formatReadyDate(result.estimatedReadyDate)}</strong> (خلال{' '}
          {result.estimatedDays} أيام شغل)
        </p>
      )}
      <div className="flex flex-wrap justify-center gap-3">
        <Link
          href={`/orders/${result.orderId}`}
          className="metal-blue inline-flex h-11 items-center rounded-sm px-5 font-medium text-white"
        >
          تابع الطلب
        </Link>
        <Link href="/models" className="glass inline-flex h-11 items-center rounded-sm px-5">
          اطلب حاجة تانية
        </Link>
      </div>
    </motion.div>
  );
}
