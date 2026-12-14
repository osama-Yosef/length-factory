'use client';

/**
 * T071 — Cart store.
 *  - Signed-in customer: `carts/{uid}` in Firestore, live (same cart on every device).
 *  - Guest: localStorage mirror; merged into the account cart right after sign-in (FR-014).
 * Writes go through firestore.rules (shape + 50 lines); prices are never stored.
 */
import type { CartLine } from '@lf/shared';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';

import {
  addBundleLine,
  addModelLine,
  changeModelLine,
  itemCount,
  mergeCarts,
  removeLine,
  sanitizeLines,
  updateLine,
  type NewBundleLine,
  type ModelLineOptions,
  type NewModelLine,
} from './cart-logic';
import { loadFirebase } from './firebase-lazy';
import { useSession } from './session';

const GUEST_KEY = 'lf.cart.v1';

export interface CartApi {
  status: 'loading' | 'ready';
  lines: CartLine[];
  count: number;
  addModel: (item: NewModelLine) => Promise<void>;
  addBundle: (item: NewBundleLine) => Promise<void>;
  update: (lineId: string, patch: { quantity?: number; note?: string }) => Promise<void>;
  remove: (lineId: string) => Promise<void>;
  /** New thickness or colours for a model line (merges with an identical line). */
  changeOptions: (lineId: string, options: ModelLineOptions) => Promise<void>;
  /** Increments on every successful add, so the header badge can bounce. */
  addedTick: number;
}

const CartContext = createContext<CartApi | null>(null);

function readGuest(): CartLine[] {
  try {
    return sanitizeLines(JSON.parse(localStorage.getItem(GUEST_KEY) ?? '[]'));
  } catch {
    return [];
  }
}

function writeGuest(lines: CartLine[]) {
  try {
    if (lines.length) localStorage.setItem(GUEST_KEY, JSON.stringify(lines));
    else localStorage.removeItem(GUEST_KEY);
  } catch {
    /* storage full or disabled: the cart still works for this visit */
  }
}

export function CartProvider({ children }: { children: ReactNode }) {
  const session = useSession();
  const uid =
    session.status === 'signed-in' && session.profile?.role === 'customer'
      ? session.user.uid
      : null;
  const [lines, setLines] = useState<CartLine[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready'>('loading');
  const [addedTick, setAddedTick] = useState(0);
  // Latest lines for the async actions below (updated on every change, never during render).
  const linesRef = useRef<CartLine[]>([]);
  useEffect(() => {
    linesRef.current = lines;
  }, [lines]);

  // Load from the right place whenever the signed-in customer changes.
  useEffect(() => {
    if (session.status === 'loading') return;
    if (session.status === 'signed-in' && !session.profile) return; // profile still loading

    if (!uid) {
      /* eslint-disable react-hooks/set-state-in-effect -- one-time read of the guest cart from localStorage */
      setLines(readGuest());
      setStatus('ready');
      /* eslint-enable react-hooks/set-state-in-effect */
      const onStorage = (e: StorageEvent) => e.key === GUEST_KEY && setLines(readGuest());
      window.addEventListener('storage', onStorage);
      return () => window.removeEventListener('storage', onStorage);
    }

    let merged = false;
    let stop: (() => void) | undefined;
    let cancelled = false;
    void loadFirebase().then(
      ({ clients: { db }, store: { doc, onSnapshot, setDoc, serverTimestamp } }) => {
        if (cancelled) return;
        const ref = doc(db, 'carts', uid);
        // Right after sign-up the profile is shown from the local write before the server
        // has it, so the rules may refuse the first listen: try again a few times.
        const listen = (attempt: number) => {
          stop = onSnapshot(
            ref,
            (snap) => {
              const remote = sanitizeLines(snap.data()?.lines);
              const guest = merged ? [] : readGuest();
              merged = true;
              if (guest.length) {
                const all = mergeCarts(remote, guest);
                writeGuest([]);
                setLines(all);
                void setDoc(ref, { lines: all, updatedAt: serverTimestamp() });
              } else {
                setLines(remote);
              }
              setStatus('ready');
            },
            () => {
              if (cancelled || attempt >= 3) return;
              window.setTimeout(() => !cancelled && listen(attempt + 1), 1000 * (attempt + 1));
            },
          );
        };
        listen(0);
      },
    );
    return () => {
      cancelled = true;
      stop?.();
    };
  }, [uid, session]);

  const save = useCallback(
    async (next: CartLine[]) => {
      linesRef.current = next;
      setLines(next);
      if (uid) {
        const {
          clients: { db },
          store: { doc, setDoc, serverTimestamp },
        } = await loadFirebase();
        await setDoc(doc(db, 'carts', uid), {
          lines: next,
          updatedAt: serverTimestamp(),
        });
      } else {
        writeGuest(next);
      }
    },
    [uid],
  );

  const api = useMemo<CartApi>(
    () => ({
      status,
      lines,
      count: itemCount(lines),
      addedTick,
      addModel: async (item) => {
        await save(addModelLine(linesRef.current, item));
        setAddedTick((t) => t + 1);
      },
      addBundle: async (item) => {
        await save(addBundleLine(linesRef.current, item));
        setAddedTick((t) => t + 1);
      },
      update: (lineId, patch) => save(updateLine(linesRef.current, lineId, patch)),
      remove: (lineId) => save(removeLine(linesRef.current, lineId)),
      changeOptions: (lineId, options) => save(changeModelLine(linesRef.current, lineId, options)),
    }),
    [status, lines, addedTick, save],
  );

  return <CartContext.Provider value={api}>{children}</CartContext.Provider>;
}

export function useCart(): CartApi {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error('useCart must be used inside <CartProvider>');
  return ctx;
}
