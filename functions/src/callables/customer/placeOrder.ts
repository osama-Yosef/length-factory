/**
 * T060 — placeOrder (contracts/callable-functions.md → placeOrder steps 1–7).
 * Prices come only from the catalog on the server; the cart holds choices, never prices.
 * One transaction: idempotency record, order, ledger charge (verified customers),
 * production copy, open-orders counter, order number and the emptied cart.
 */
import { computeCartTotals, DomainError, PlaceOrderInputSchema, priceCartLine } from '@lf/shared';
import { FieldValue } from 'firebase-admin/firestore';

import { actorOf } from '../../lib/auth.js';
import { secureCallable } from '../../lib/callable.js';
import { db } from '../../lib/db.js';
import { appError } from '../../lib/errors.js';
import { withIdempotency } from '../../lib/idempotency.js';
import { postLedgerEntry, readCustomer } from '../../lib/ledger.js';
import { orderLineSnapshot, readCart, readCatalogFor, readDeliveryEstimate } from '../../lib/orders.js';
import { adjustOpenOrders, createProductionOrder } from '../../lib/production.js';

export interface PlaceOrderResult extends Record<string, unknown> {
  orderId: string;
  orderNumber: string;
  status: 'in_production' | 'awaiting_approval';
  totalCents: number;
  estimatedDays: number;
  estimatedReadyDate: string;
}

export const placeOrder = secureCallable(
  {
    name: 'placeOrder',
    schema: PlaceOrderInputSchema,
    role: 'customer',
    rateLimit: { max: 10, windowSec: 3600 },
  },
  async (input, { caller }) => {
    const uid = caller!.uid;
    return withIdempotency<PlaceOrderResult>(uid, input.idempotencyKey, async (tx) => {
      // ── reads ────────────────────────────────────────────────────────────
      const customer = await readCustomer(tx, uid);
      const cart = await readCart(tx, uid);
      if (cart.length === 0) throw appError('INVALID_INPUT');
      const { models, offers } = await readCatalogFor(tx, cart);
      const delivery = await readDeliveryEstimate(tx);
      const counterRef = db().doc('counters/orders');
      const counter = Number((await tx.get(counterRef)).data()?.next ?? 1001);

      // ── pricing (server-side only) ───────────────────────────────────────
      const now = Date.now();
      const priced = cart.map((line) => {
        try {
          return priceCartLine({ line, models, offers, now });
        } catch (err) {
          // A product removed from the catalog since it was added = stale cart.
          if (err instanceof DomainError && err.reason === 'NOT_FOUND') throw appError('OPTION_UNAVAILABLE');
          throw err;
        }
      });
      const totals = computeCartTotals(priced);
      if (totals.totalCents !== input.expectedTotalCents) {
        throw appError('PRICE_CHANGED', {
          ...totals,
          lines: priced.map((p) => ({ lineId: p.lineId, unitPriceCents: p.unitPriceCents, discountCents: p.discountCents, lineTotalCents: p.lineTotalCents })),
        });
      }

      // ── writes ───────────────────────────────────────────────────────────
      const verified = customer.verified;
      const status = verified ? 'in_production' : 'awaiting_approval';
      const orderRef = db().collection('orders').doc();
      const orderNumber = `LF-${counter}`;
      const lines = priced.map((p, i) => orderLineSnapshot(p, cart[i]!, models));

      tx.set(orderRef, {
        orderNumber,
        customerId: uid,
        customerName: customer.name,
        customerPhone: customer.phone,
        lines,
        ...totals,
        ...(input.customerNote ? { customerNote: input.customerNote } : {}),
        status,
        production: {},
        estimatedDays: delivery.estimatedDays,
        estimatedReadyDate: delivery.readyAt,
        idempotencyKey: input.idempotencyKey,
        createdAt: FieldValue.serverTimestamp(),
        ...(verified ? { approvedAt: FieldValue.serverTimestamp() } : {}),
      });
      tx.set(counterRef, { next: counter + 1 });

      if (verified) {
        postLedgerEntry(tx, customer, { type: 'order_charge', amountCents: totals.totalCents, orderId: orderRef.id, actor: actorOf(caller!) });
        createProductionOrder(tx, orderRef.id, { orderNumber, customerName: customer.name, lines, ...(input.customerNote ? { customerNote: input.customerNote } : {}) });
        adjustOpenOrders(tx, +1);
      }
      tx.set(db().doc(`carts/${uid}`), { lines: [], updatedAt: FieldValue.serverTimestamp() });

      return {
        orderId: orderRef.id,
        orderNumber,
        status,
        totalCents: totals.totalCents,
        estimatedDays: delivery.estimatedDays,
        estimatedReadyDate: delivery.readyDate,
      };
    });
  },
);
