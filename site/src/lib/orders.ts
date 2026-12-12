'use client';

/**
 * T093/T094 — The customer's orders, followed live from Firestore (FR-041).
 * Rules only let a customer read orders whose `customerId` is their own uid.
 * The pure helpers (status groups, timeline) are unit-tested in orders.test.ts.
 */
import { customerStatusLabel, type OrderStatus, type ProductionProgress } from '@lf/shared';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  Timestamp,
  where,
  type DocumentData,
} from 'firebase/firestore';
import { useEffect, useState } from 'react';

import { firebase } from './firebase';

export interface OrderColor {
  name: string;
  hex: string;
}

export interface OrderLine {
  lineId: string;
  kind: 'model' | 'bundle';
  quantity: number;
  unitPriceCents: number;
  discountCents: number;
  lineTotalCents: number;
  modelName: string;
  note?: string;
  imagePublicId?: string;
  thickness?: { label: string };
  bodyColor?: OrderColor;
  accessoryColor?: OrderColor;
  bundleItems?: {
    modelName: string;
    quantity: number;
    thickness: { label: string };
    bodyColor: OrderColor;
    accessoryColor: OrderColor;
  }[];
}

export interface CustomerOrder {
  id: string;
  orderNumber: string;
  status: OrderStatus;
  production: { cutAt?: Date; weldedAt?: Date; paintedAt?: Date };
  lines: OrderLine[];
  subtotalCents: number;
  discountCents: number;
  totalCents: number;
  /** true while the factory has not approved it: totals are what the customer saw */
  isEstimate: boolean;
  estimatedDays?: number;
  estimatedReadyDate?: Date;
  customerNote?: string;
  rejectionReason?: string;
  cancelReason?: string;
  createdAt?: Date;
  approvedAt?: Date;
  readyAt?: Date;
  deliveredAt?: Date;
  rejectedAt?: Date;
  cancelledAt?: Date;
}

const toDate = (v: unknown): Date | undefined => (v instanceof Timestamp ? v.toDate() : undefined);

export function orderFromDoc(id: string, d: DocumentData): CustomerOrder {
  const p = (d.production ?? {}) as Record<string, unknown>;
  return {
    id,
    orderNumber: String(d.orderNumber ?? ''),
    status: d.status as OrderStatus,
    production: {
      cutAt: toDate(p.cutAt),
      weldedAt: toDate(p.weldedAt),
      paintedAt: toDate(p.paintedAt),
    },
    lines: Array.isArray(d.lines) ? (d.lines as OrderLine[]) : [],
    // Before approval the order holds only the estimate the customer saw (Spark plan).
    subtotalCents: Number(d.subtotalCents ?? d.totalCents ?? d.estimatedTotalCents ?? 0),
    discountCents: Number(d.discountCents ?? 0),
    totalCents: Number(d.totalCents ?? d.estimatedTotalCents ?? 0),
    isEstimate: typeof d.totalCents !== 'number',
    estimatedDays: typeof d.estimatedDays === 'number' ? d.estimatedDays : undefined,
    estimatedReadyDate: toDate(d.estimatedReadyDate),
    customerNote: typeof d.customerNote === 'string' ? d.customerNote : undefined,
    rejectionReason: typeof d.rejectionReason === 'string' ? d.rejectionReason : undefined,
    cancelReason: typeof d.cancelReason === 'string' ? d.cancelReason : undefined,
    createdAt: toDate(d.createdAt),
    approvedAt: toDate(d.approvedAt),
    readyAt: toDate(d.readyAt),
    deliveredAt: toDate(d.deliveredAt),
    rejectedAt: toDate(d.rejectedAt),
    cancelledAt: toDate(d.cancelledAt),
  };
}

// ── Status presentation ────────────────────────────────────────────────────

export const statusLabel = (o: Pick<CustomerOrder, 'status' | 'production'>): string =>
  customerStatusLabel({ status: o.status, production: o.production as ProductionProgress });

export type StatusTone = 'neutral' | 'blue' | 'orange' | 'success' | 'danger' | 'warning';

export function statusTone(status: OrderStatus): StatusTone {
  switch (status) {
    case 'awaiting_approval':
      return 'warning';
    case 'in_production':
      return 'blue';
    case 'ready':
      return 'orange';
    case 'delivered':
      return 'success';
    default:
      return 'danger';
  }
}

/** The filter chips on /orders. */
export const STATUS_FILTERS = [
  { id: 'all', label: 'الكل', statuses: null },
  { id: 'pending', label: 'بانتظار الموافقة', statuses: ['awaiting_approval'] },
  { id: 'production', label: 'في التصنيع', statuses: ['in_production'] },
  { id: 'ready', label: 'جاهز', statuses: ['ready'] },
  { id: 'delivered', label: 'اتسلم', statuses: ['delivered'] },
  { id: 'closed', label: 'مرفوض أو ملغي', statuses: ['rejected', 'cancelled'] },
] as const satisfies readonly {
  id: string;
  label: string;
  statuses: readonly OrderStatus[] | null;
}[];

export type StatusFilterId = (typeof STATUS_FILTERS)[number]['id'];

export function filterOrders<T extends Pick<CustomerOrder, 'status'>>(
  orders: T[],
  filter: StatusFilterId,
): T[] {
  const f = STATUS_FILTERS.find((s) => s.id === filter);
  if (!f?.statuses) return orders;
  const allowed: readonly OrderStatus[] = f.statuses;
  return orders.filter((o) => allowed.includes(o.status));
}

// ── Timeline (FR-041) ──────────────────────────────────────────────────────

export interface TimelineStep {
  key: string;
  label: string;
  at?: Date;
  state: 'done' | 'current' | 'upcoming' | 'stopped';
}

/**
 * The order's journey: sent → received → welding → painting → ready → delivered. The latest
 * step reached is "current" (the order is there now); the ones before it are "done".
 * A rejected or cancelled order keeps the steps it reached and ends with a "stopped" step.
 */
export function orderTimeline(o: CustomerOrder): TimelineStep[] {
  const steps: { key: string; label: string; at?: Date; done: boolean }[] = [
    { key: 'sent', label: 'اتبعت للمصنع', at: o.createdAt, done: true },
    { key: 'received', label: 'مستلم، في التقطيع', at: o.approvedAt, done: !!o.approvedAt },
    { key: 'weld', label: 'في اللحام', at: o.production.cutAt, done: !!o.production.cutAt },
    { key: 'paint', label: 'في الرش', at: o.production.weldedAt, done: !!o.production.weldedAt },
    {
      key: 'ready',
      label: 'جاهز للتسليم',
      at: o.readyAt ?? o.production.paintedAt,
      done: o.status === 'ready' || o.status === 'delivered' || !!o.production.paintedAt,
    },
    { key: 'delivered', label: 'اتسلم', at: o.deliveredAt, done: o.status === 'delivered' },
  ];

  if (o.status === 'rejected' || o.status === 'cancelled') {
    const reached = steps.filter((s) => s.done);
    return [
      ...reached.map((s) => ({ key: s.key, label: s.label, at: s.at, state: 'done' as const })),
      {
        key: o.status,
        label: o.status === 'rejected' ? 'مرفوض' : 'ملغي',
        at: o.status === 'rejected' ? o.rejectedAt : o.cancelledAt,
        state: 'stopped',
      },
    ];
  }

  // Waiting for the factory: the approval itself is the current step.
  if (o.status === 'awaiting_approval') {
    return steps.map((s, i) => ({
      key: s.key,
      label: i === 1 ? 'بانتظار موافقة المصنع' : s.label,
      at: i === 0 ? s.at : undefined,
      state: i === 0 ? 'done' : i === 1 ? 'current' : 'upcoming',
    }));
  }

  // The latest step reached is where the order is now; delivered orders are complete.
  const latest = steps.reduce((last, s, i) => (s.done ? i : last), 0);
  return steps.map((s, i) => ({
    key: s.key,
    label: s.label,
    at: i <= latest ? s.at : undefined,
    state: i < latest || o.status === 'delivered' ? 'done' : i === latest ? 'current' : 'upcoming',
  }));
}

// ── Live data ──────────────────────────────────────────────────────────────

export type Live<T> =
  { status: 'loading' } | { status: 'error' } | { status: 'ready'; data: T; fromCache: boolean };

export const ORDERS_PAGE_SIZE = 20;

/** The customer's newest `max` orders, live. */
export function useMyOrders(
  uid: string | undefined,
  max: number,
): Live<{ orders: CustomerOrder[]; hasMore: boolean }> {
  const [state, setState] = useState<Live<{ orders: CustomerOrder[]; hasMore: boolean }>>({
    status: 'loading',
  });

  useEffect(() => {
    if (!uid) return;
    const q = query(
      collection(firebase().db, 'orders'),
      where('customerId', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(max + 1),
    );
    return onSnapshot(
      q,
      { includeMetadataChanges: true },
      (snap) => {
        const orders = snap.docs.map((d) =>
          orderFromDoc(d.id, d.data({ serverTimestamps: 'estimate' })),
        );
        setState({
          status: 'ready',
          data: { orders: orders.slice(0, max), hasMore: orders.length > max },
          fromCache: snap.metadata.fromCache,
        });
      },
      () => setState({ status: 'error' }),
    );
  }, [uid, max]);

  return uid ? state : { status: 'loading' };
}

/** One order, live. `null` when it does not exist or is not the customer's. */
export function useOrder(id: string, enabled: boolean): Live<CustomerOrder | null> {
  const [state, setState] = useState<Live<CustomerOrder | null>>({ status: 'loading' });

  useEffect(() => {
    if (!enabled) return;
    return onSnapshot(
      doc(firebase().db, 'orders', id),
      { includeMetadataChanges: true },
      (snap) =>
        setState({
          status: 'ready',
          data: snap.exists()
            ? orderFromDoc(snap.id, snap.data({ serverTimestamps: 'estimate' }))
            : null,
          fromCache: snap.metadata.fromCache,
        }),
      // Rules deny reading someone else's order: show it as not found.
      (err) =>
        setState(
          err.code === 'permission-denied'
            ? { status: 'ready', data: null, fromCache: false }
            : { status: 'error' },
        ),
    );
  }, [id, enabled]);

  return enabled ? state : { status: 'loading' };
}

export const formatOrderDate = (d: Date | undefined, withTime = false): string =>
  d
    ? new Intl.DateTimeFormat('ar-EG', {
        day: 'numeric',
        month: 'long',
        ...(withTime ? { hour: 'numeric', minute: '2-digit' } : { year: 'numeric' }),
        timeZone: 'Africa/Cairo',
      }).format(d)
    : '';
