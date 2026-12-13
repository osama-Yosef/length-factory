'use client';

/**
 * T064 — The customer's session for the whole site.
 *  - Firebase Auth restores the session from the browser (remembered across visits, FR-002).
 *  - `users/{uid}` is followed live: if the factory suspends the account (FR-031) the
 *    customer is signed out at once, on every open tab.
 *  - `useRequireCustomer()` guards the customer pages. Firebase keeps the session in the
 *    browser (not in a cookie) and the site is static, so the guard runs here; the data
 *    itself is protected by firestore.rules either way.
 *  - T138 — 30-day limit (FR-003, Spark plan): a session ends 30 days after the last
 *    sign-in (`auth_time`). "Sign out everywhere" (FR-004) writes `users/{uid}.signedOutAt`;
 *    every open tab sees it in the profile snapshot and signs out (`sessionVerdict`).
 */
import type { User } from 'firebase/auth';
import { usePathname, useRouter } from 'next/navigation';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

import { afterFirstPaint } from './after-first-paint';
import { loadFirebase } from './firebase-lazy';
import { loginUrlFor } from './safe-next';

/** Set while someone is signed in on this browser; a guest never had it. */
export const SIGNED_IN_HINT = 'lf:signed-in';

/** Public pages: a guest sees them without Firebase, so it can wait until after the first paint. */
const PUBLIC_PATH = /^\/(?:models(?:\/.*)?|offers\/?)?$/;

/**
 * Whether the session can start after the first paint (pure, unit-tested): only on the
 * public pages, and only for a browser where nobody is signed in. Customers and the
 * customer pages start it at once, as before.
 */
export function sessionCanWait(pathname: string, signedInHint: boolean): boolean {
  return !signedInHint && PUBLIC_PATH.test(pathname);
}

function readHint(): boolean {
  try {
    return window.localStorage.getItem(SIGNED_IN_HINT) === '1';
  } catch {
    return true; // storage blocked: start at once, as before
  }
}

function writeHint(signedIn: boolean): void {
  try {
    if (signedIn) window.localStorage.setItem(SIGNED_IN_HINT, '1');
    else window.localStorage.removeItem(SIGNED_IN_HINT);
  } catch {
    // storage blocked: the session still works, it just starts at once next time
  }
}

export interface CustomerProfile {
  name: string;
  phone: string;
  email?: string;
  role: 'customer' | 'admin' | 'worker';
  isActive: boolean;
  verified?: boolean;
  balanceCents?: number;
  totalChargedCents?: number;
  totalPaidCents?: number;
}

export type Session =
  | { status: 'loading' }
  | { status: 'signed-out'; reason?: SignOutReason }
  | { status: 'signed-in'; user: User; profile: CustomerProfile | null };

export type SignOutReason = 'suspended' | 'expired';

/** T140 — a customer signs in again 30 days after the last sign-in (rules check the same). */
export const SESSION_LIMIT_MS = 30 * 24 * 60 * 60 * 1000;

/**
 * Whether this sign-in may continue (pure, unit-tested). The rules refuse the same tokens,
 * so this only makes the browser notice first and show a clear message:
 *  - 'expired': signed in more than 30 days ago;
 *  - 'revoked': "خروج من كل الأجهزة" was used after this sign-in.
 */
export function sessionVerdict(
  authTimeMs: number,
  signedOutAtMs: number | null,
  nowMs: number,
): 'ok' | 'expired' | 'revoked' {
  if (signedOutAtMs !== null && authTimeMs <= signedOutAtMs) return 'revoked';
  if (nowMs - authTimeMs > SESSION_LIMIT_MS) return 'expired';
  return 'ok';
}

/** Sign-in time of the current token (`auth_time`), in ms. */
async function authTimeOf(user: User): Promise<number | null> {
  try {
    const t = await user.getIdTokenResult();
    const ms = Date.parse(t.authTime);
    return Number.isFinite(ms) ? ms : null;
  } catch {
    return null; // offline: decide on the next visit
  }
}

/**
 * "خروج من كل الأجهزة": stamps `users/{uid}.signedOutAt`. From then on the rules refuse
 * every token issued before it, on every device, and each device signs out on its next read.
 */
export async function signOutEverywhere(): Promise<void> {
  const { clients, auth, store } = await loadFirebase();
  const user = clients.auth.currentUser;
  if (user) {
    await store.updateDoc(store.doc(clients.db, 'users', user.uid), {
      signedOutAt: store.serverTimestamp(),
    });
  }
  await auth.signOut(clients.auth);
}

const SessionContext = createContext<Session>({ status: 'loading' });

export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session>({ status: 'loading' });

  useEffect(() => {
    let stopProfile: (() => void) | undefined;
    let stopAuth: (() => void) | undefined;
    let cancelled = false;

    const start = () =>
      void loadFirebase().then(({ clients, auth: authApi, store }) => {
        if (cancelled) return;
        const { auth, db } = clients;
        const { onAuthStateChanged, signOut } = authApi;
        const { doc, onSnapshot } = store;
        stopAuth = onAuthStateChanged(auth, (user) => {
          stopProfile?.();
          stopProfile = undefined;
          writeHint(Boolean(user));
          if (!user) {
            setSession((prev) =>
              prev.status === 'signed-out' && prev.reason ? prev : { status: 'signed-out' },
            );
            return;
          }
          setSession({ status: 'signed-in', user, profile: null });
          const end = (reason: SignOutReason) => {
            if (auth.currentUser?.uid !== user.uid) return;
            setSession({ status: 'signed-out', reason });
            void signOut(auth);
          };
          const authTime = authTimeOf(user);
          stopProfile = onSnapshot(
            doc(db, 'users', user.uid),
            (snap) => {
              const data = snap.data();
              const profile = snap.exists() ? (data as CustomerProfile) : null;
              if (profile && profile.isActive === false) return end('suspended');
              const signedOutAt = data?.signedOutAt;
              void authTime.then((t) => {
                if (t === null) return;
                const verdict = sessionVerdict(
                  t,
                  signedOutAt && typeof signedOutAt.toMillis === 'function'
                    ? signedOutAt.toMillis()
                    : null,
                  Date.now(),
                );
                if (verdict !== 'ok') end('expired');
              });
              setSession({ status: 'signed-in', user, profile });
            },
            // Rules deny reads once the account is disabled or deleted: treat as signed out.
            () => void signOut(auth),
          );
        });
      });

    // A guest on a public page: show the page as signed out now (guest cart, "دخول"),
    // and let Firebase confirm it once the page has painted.
    let cancelWait: (() => void) | undefined;
    if (sessionCanWait(window.location.pathname, readHint())) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- provisional state until Firebase confirms
      setSession({ status: 'signed-out' });
      cancelWait = afterFirstPaint(start);
    } else {
      start();
    }

    return () => {
      cancelled = true;
      cancelWait?.();
      stopProfile?.();
      stopAuth?.();
    };
  }, []);

  return <SessionContext.Provider value={session}>{children}</SessionContext.Provider>;
}

export const useSession = (): Session => useContext(SessionContext);

/**
 * For customer pages: sends signed-out visitors to `/login?next=<this page>`.
 * Returns the session; render a skeleton until `status === 'signed-in'`.
 */
export function useRequireCustomer(): Session {
  const session = useSession();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (session.status !== 'signed-out') return;
    const query = typeof window === 'undefined' ? '' : window.location.search;
    const target = loginUrlFor(`${pathname}${query}`);
    router.replace(session.reason ? `${target}&${session.reason}=1` : target);
  }, [session, pathname, router]);

  return session;
}
