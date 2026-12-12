'use client';

/**
 * T074 / T141 — Order confirmation (Spark plan).
 *  - One batch from the browser (`lib/place-order.ts`): the order, the customer's pending
 *    count and the emptied cart are written together or not at all.
 *  - The order id is the idempotency key, kept across retries after a network error, so a
 *    double click or a flaky connection can never create two orders (FR-017).
 *  - The total is an ESTIMATE: the factory confirms the final price when it approves the
 *    order (automatically for verified customers while the admin app is open).
 */
import { formatEGP } from '@lf/shared';
import { doc, getDoc, serverTimestamp, writeBatch } from 'firebase/firestore';
import { AnimatePresence, motion } from 'motion/react';
import Link from 'next/link';
import { useRef, useState } from 'react';

import { useReducedMotionSafe } from '@/components/motion';
import { Button } from '@/components/ui/button';
import { AppError, firebase, toAppError } from '@/lib/firebase';
import { blockedReason, orderDocFrom, type OrderDraft } from '@/lib/place-order';

export interface PlaceOrderResult {
  orderId: string;
  estimatedTotalCents: number;
  estimatedDays: number;
}

type State = { kind: 'idle' } | { kind: 'pending' } | { kind: 'error'; message: string };

async function submitOrder(key: string, draft: OrderDraft): Promise<void> {
  const { db } = firebase();
  const orderRef = doc(db, 'orders', key);
  // A retry of an attempt that did reach the server: the order is already there.
  const existing = await getDoc(orderRef).catch(() => null);
  if (existing?.exists()) return;

  const userRef = doc(db, 'users', draft.uid);
  const profile = (await getDoc(userRef)).data() ?? {};
  const blocked = blockedReason(profile);
  if (blocked) throw new AppError('FORBIDDEN', blocked);

  const batch = writeBatch(db);
  batch.set(orderRef, { ...orderDocFrom(draft), createdAt: serverTimestamp() });
  batch.update(userRef, {
    pendingOrders: Number(profile.pendingOrders ?? 0) + 1,
    lastOrderId: key,
  });
  batch.delete(doc(db, 'carts', draft.uid));
  await batch.commit();
}

export function ConfirmOrder({
  draft,
  disabled,
  onPlaced,
}: {
  /** everything but the note, which is typed here */
  draft: Omit<OrderDraft, 'customerNote'>;
  disabled: boolean;
  onPlaced: (result: PlaceOrderResult) => void;
}) {
  const [state, setState] = useState<State>({ kind: 'idle' });
  const [note, setNote] = useState('');
  const keyRef = useRef<string | null>(null);

  async function confirm() {
    if (state.kind === 'pending') return;
    // Firestore ids: 20 url-safe characters, from a strong random source.
    keyRef.current ??= crypto.randomUUID().replaceAll('-', '').slice(0, 20);
    const key = keyRef.current;
    setState({ kind: 'pending' });
    try {
      await submitOrder(key, { ...draft, customerNote: note });
      keyRef.current = null;
      setState({ kind: 'idle' });
      onPlaced({
        orderId: key,
        estimatedTotalCents: draft.estimatedTotalCents,
        estimatedDays: draft.estimatedDays,
      });
    } catch (err) {
      const e = err instanceof AppError ? err : toAppError(err);
      // NETWORK / INTERNAL: keep the key, so "حاول تاني" cannot create a second order.
      if (e.reason !== 'NETWORK' && e.reason !== 'INTERNAL') keyRef.current = null;
      setState({ kind: 'error', message: e.message });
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

      <p className="text-xs text-ink-muted">
        الإجمالي ده تقديري بأسعار النهارده. المصنع بيأكد السعر النهائي لما يوافق على الطلب، وبتلاقيه
        في صفحة الطلب.
      </p>
      <Button
        size="lg"
        loading={state.kind === 'pending'}
        disabled={disabled}
        onClick={confirm}
      >
        {state.kind === 'error' ? 'حاول تاني' : 'ابعت الطلب'}
      </Button>
    </div>
  );
}

export function OrderPlaced({ result }: { result: PlaceOrderResult }) {
  const { reduce } = useReducedMotionSafe();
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
      <h2 className="font-display text-2xl font-bold">طلبك وصل للمصنع</h2>
      <p className="text-ink-muted">
        الإجمالي التقديري{' '}
        <strong className="tabular text-ink">{formatEGP(result.estimatedTotalCents)}</strong> · التصنيع
        خلال حوالي <strong className="tabular text-ink">{result.estimatedDays}</strong> أيام شغل
      </p>
      <p className="max-w-md text-sm text-ink-muted">
        المصنع هيراجع الطلب ويأكد السعر النهائي، وبعدها بيتحط له رقم ويدخل التصنيع. هتلاقي حالته
        في صفحة طلباتي.
      </p>
      <div className="flex flex-wrap justify-center gap-3">
        <Link
          href={`/orders/view?id=${encodeURIComponent(result.orderId)}`}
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
