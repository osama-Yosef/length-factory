/**
 * Delivery estimate (spec FR-015, research.md R10):
 *   estimatedDays = clamp(baseDays + floor(openOrders / ordersPerExtraDay), baseDays, maxDays)
 * Ready date counts working days on the Africa/Cairo calendar; Friday is the weekly day off.
 */
export interface DeliverySettings {
  baseDays: number;
  maxDays: number;
  ordersPerExtraDay: number;
  /** 0 = Sunday … 6 = Saturday */
  weekendDays: number[];
  timezone: string;
}

export const DEFAULT_DELIVERY_SETTINGS: DeliverySettings = {
  baseDays: 3,
  maxDays: 8,
  ordersPerExtraDay: 5,
  weekendDays: [5],
  timezone: 'Africa/Cairo',
};

function rawDays(openOrders: number, s: DeliverySettings): number {
  const open = Math.max(0, Math.floor(openOrders));
  const perDay = Math.max(1, Math.floor(s.ordersPerExtraDay));
  return s.baseDays + Math.floor(open / perDay);
}

export function estimateDeliveryDays(openOrders: number, s: DeliverySettings): number {
  return Math.min(Math.max(rawDays(openOrders, s), s.baseDays), s.maxDays);
}

/** True when the queue needs more than `maxDays` — the admin gets a warning (spec edge case). */
export function isOverCapacity(openOrders: number, s: DeliverySettings): boolean {
  return rawDays(openOrders, s) > s.maxDays;
}

/** Calendar date (Y, M, D) of `instant` in `timeZone`. */
function zonedDate(instant: Date, timeZone: string): { y: number; m: number; d: number } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(instant);
  const get = (type: string) => Number(parts.find((p) => p.type === type)!.value);
  return { y: get('year'), m: get('month'), d: get('day') };
}

/**
 * Ready date as `YYYY-MM-DD` on the shop's calendar: the order day itself does not count,
 * then `days` working days are added, skipping `weekendDays`.
 */
export function estimateReadyDate(now: Date, days: number, s: DeliverySettings): string {
  const { y, m, d } = zonedDate(now, s.timezone);
  // Pure calendar arithmetic in UTC (no DST effects) on the zoned calendar date.
  const cursor = new Date(Date.UTC(y, m - 1, d));
  let added = 0;
  while (added < days) {
    cursor.setUTCDate(cursor.getUTCDate() + 1);
    if (!s.weekendDays.includes(cursor.getUTCDay())) added++;
  }
  return cursor.toISOString().slice(0, 10);
}
