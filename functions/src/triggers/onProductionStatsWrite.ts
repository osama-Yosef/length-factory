/**
 * T036 — Keeps the public delivery estimate in step with the factory queue (FR-015).
 * stats/production.openOrders + settings/delivery → publicConfig/delivery.estimatedDays,
 * and stats/production.overCapacity (admin warning). Writes only when something changed,
 * so updating `overCapacity` on stats does not loop.
 */
import {
  DEFAULT_DELIVERY_SETTINGS,
  estimateDeliveryDays,
  isOverCapacity,
  type DeliverySettings,
} from '@lf/shared';
import { FieldValue } from 'firebase-admin/firestore';
import { onDocumentWritten } from 'firebase-functions/firestore';

import { REGION } from '../lib/callable.js';
import { db } from '../lib/db.js';

export async function recomputeDeliveryEstimate(): Promise<{ estimatedDays: number; overCapacity: boolean }> {
  const [statsSnap, settingsSnap, publicSnap] = await Promise.all([
    db().doc('stats/production').get(),
    db().doc('settings/delivery').get(),
    db().doc('publicConfig/delivery').get(),
  ]);
  const settings: DeliverySettings = { ...DEFAULT_DELIVERY_SETTINGS, ...(settingsSnap.data() as Partial<DeliverySettings>) };
  const openOrders = Math.max(0, Number(statsSnap.data()?.openOrders ?? 0));
  const estimatedDays = estimateDeliveryDays(openOrders, settings);
  const overCapacity = isOverCapacity(openOrders, settings);

  if (publicSnap.data()?.estimatedDays !== estimatedDays) {
    await db().doc('publicConfig/delivery').set({ estimatedDays, updatedAt: FieldValue.serverTimestamp() });
  }
  if (statsSnap.data()?.overCapacity !== overCapacity) {
    await db().doc('stats/production').set({ overCapacity }, { merge: true });
  }
  return { estimatedDays, overCapacity };
}

export const onProductionStatsWrite = onDocumentWritten(
  { document: 'stats/production', region: REGION },
  async () => {
    await recomputeDeliveryEstimate();
  },
);
