'use client';

/**
 * T095 — The customer's account history (read-only; only the factory posts entries).
 * Rules let a customer read ledger entries whose `customerId` is their own uid.
 */
import {
  collection,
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
import type { Live } from './orders';

export type LedgerType = 'order_charge' | 'payment' | 'adjustment' | 'order_reversal';

export interface LedgerEntry {
  id: string;
  type: LedgerType;
  /** + adds to what the customer owes, − reduces it */
  amountCents: number;
  balanceAfterCents: number;
  orderId?: string;
  note?: string;
  reason?: string;
  createdAt?: Date;
}

export function ledgerFromDoc(id: string, d: DocumentData): LedgerEntry {
  return {
    id,
    type: d.type as LedgerType,
    amountCents: Number(d.amountCents ?? 0),
    balanceAfterCents: Number(d.balanceAfterCents ?? 0),
    orderId: typeof d.orderId === 'string' ? d.orderId : undefined,
    note: typeof d.note === 'string' ? d.note : undefined,
    reason: typeof d.reason === 'string' ? d.reason : undefined,
    createdAt: d.createdAt instanceof Timestamp ? d.createdAt.toDate() : undefined,
  };
}

export const LEDGER_LABEL: Record<LedgerType, string> = {
  order_charge: 'طلب',
  payment: 'دفعة',
  adjustment: 'تسوية من المصنع',
  order_reversal: 'إلغاء طلب',
};

export const LEDGER_PAGE_SIZE = 15;

export function useLedger(
  uid: string | undefined,
  max: number,
): Live<{ entries: LedgerEntry[]; hasMore: boolean }> {
  const [state, setState] = useState<Live<{ entries: LedgerEntry[]; hasMore: boolean }>>({
    status: 'loading',
  });

  useEffect(() => {
    if (!uid) return;
    const q = query(
      collection(firebase().db, 'ledger'),
      where('customerId', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(max + 1),
    );
    return onSnapshot(
      q,
      { includeMetadataChanges: true },
      (snap) => {
        const entries = snap.docs.map((d) =>
          ledgerFromDoc(d.id, d.data({ serverTimestamps: 'estimate' })),
        );
        setState({
          status: 'ready',
          data: { entries: entries.slice(0, max), hasMore: entries.length > max },
          fromCache: snap.metadata.fromCache,
        });
      },
      () => setState({ status: 'error' }),
    );
  }, [uid, max]);

  return uid ? state : { status: 'loading' };
}
