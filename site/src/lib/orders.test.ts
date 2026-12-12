import { Timestamp } from 'firebase/firestore';
import { describe, expect, it } from 'vitest';

import { filterOrders, orderFromDoc, orderTimeline, type CustomerOrder } from './orders';

const t = (h: number) => new Date(Date.UTC(2026, 11, 10, h));
const base = (over: Partial<CustomerOrder> = {}): CustomerOrder => ({
  id: 'o1',
  orderNumber: 'LF-1001',
  status: 'awaiting_approval',
  production: {},
  lines: [],
  subtotalCents: 0,
  discountCents: 0,
  totalCents: 0,
  isEstimate: false,
  createdAt: t(8),
  ...over,
});
const states = (o: CustomerOrder) => orderTimeline(o).map((s) => `${s.key}:${s.state}`);

describe('orderTimeline', () => {
  it('waits for approval after sending', () => {
    const tl = orderTimeline(base());
    expect(states(base())).toEqual([
      'sent:done',
      'received:current',
      'weld:upcoming',
      'paint:upcoming',
      'ready:upcoming',
      'delivered:upcoming',
    ]);
    expect(tl[1]!.label).toBe('بانتظار موافقة المصنع');
  });

  it('follows the production steps with their times', () => {
    const o = base({ status: 'in_production', approvedAt: t(9), production: { cutAt: t(10) } });
    expect(states(o)).toEqual([
      'sent:done',
      'received:done',
      'weld:current',
      'paint:upcoming',
      'ready:upcoming',
      'delivered:upcoming',
    ]);
    expect(orderTimeline(o)[2]!.at).toEqual(t(10));
  });

  it('is at "ready" once painted', () => {
    const o = base({
      status: 'ready',
      approvedAt: t(9),
      production: { cutAt: t(10), weldedAt: t(11), paintedAt: t(12) },
      readyAt: t(12),
    });
    expect(states(o)).toEqual([
      'sent:done',
      'received:done',
      'weld:done',
      'paint:done',
      'ready:current',
      'delivered:upcoming',
    ]);
  });

  it('is complete once delivered', () => {
    const o = base({
      status: 'delivered',
      approvedAt: t(9),
      production: { cutAt: t(10), weldedAt: t(11), paintedAt: t(12) },
      readyAt: t(12),
      deliveredAt: t(14),
    });
    expect(orderTimeline(o).every((s) => s.state === 'done')).toBe(true);
  });

  it('stops where a cancelled order was', () => {
    const o = base({ status: 'cancelled', approvedAt: t(9), cancelledAt: t(10) });
    expect(states(o)).toEqual(['sent:done', 'received:done', 'cancelled:stopped']);
  });

  it('shows rejection right after sending', () => {
    expect(states(base({ status: 'rejected', rejectedAt: t(9) }))).toEqual([
      'sent:done',
      'rejected:stopped',
    ]);
  });
});

describe('filterOrders', () => {
  const orders = (
    ['awaiting_approval', 'in_production', 'ready', 'rejected', 'cancelled'] as const
  ).map((status) => ({ status }));
  it('groups rejected and cancelled together', () => {
    expect(filterOrders(orders, 'closed').map((o) => o.status)).toEqual(['rejected', 'cancelled']);
    expect(filterOrders(orders, 'all')).toHaveLength(5);
  });
});

describe('orderFromDoc', () => {
  it('turns timestamps into dates and keeps missing ones undefined', () => {
    const o = orderFromDoc('x', {
      orderNumber: 'LF-1',
      status: 'in_production',
      production: { cutAt: Timestamp.fromDate(t(10)) },
      totalCents: 500,
    });
    expect(o.production.cutAt).toEqual(t(10));
    expect(o.production.weldedAt).toBeUndefined();
    expect(o.subtotalCents).toBe(500);
  });
});
