'use client';

/**
 * T064 — The customer's session for the whole site.
 *  - Firebase Auth restores the session from the browser (remembered across visits, FR-002).
 *  - `users/{uid}` is followed live: if the factory suspends the account (FR-031) the
 *    customer is signed out at once, on every open tab.
 *  - `useRequireCustomer()` guards the customer pages. Firebase keeps the session in the
 *    browser (not in a cookie), so the proxy cannot see it; the guard runs here, and the
 *    data itself is protected by firestore.rules either way.
 *  - T092 — 30-day inactivity limit (FR-003): `sessions/{uid}.lastSeenAt` is written at
 *    most once a day; a visit after 30 idle days signs out. Each visit also refreshes the
 *    token once, so "sign out everywhere" (FR-004) takes effect at the next page load
 *    instead of up to an hour later.
 */
import type { User } from 'firebase/auth';
import { usePathname, useRouter } from 'next/navigation';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

import { loadFirebase } from './firebase-lazy';
import { loginUrlFor } from './safe-next';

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

export const INACTIVITY_LIMIT_MS = 30 * 24 * 60 * 60 * 1000;
export const HEARTBEAT_EVERY_MS = 24 * 60 * 60 * 1000;

/** What to do with `sessions/{uid}` on a visit (pure, unit-tested). */
export function heartbeatAction(
  lastSeenAtMs: number | null,
  nowMs: number,
): 'expire' | 'write' | 'none' {
  if (lastSeenAtMs === null) return 'write';
  if (nowMs - lastSeenAtMs > INACTIVITY_LIMIT_MS) return 'expire';
  return nowMs - lastSeenAtMs >= HEARTBEAT_EVERY_MS ? 'write' : 'none';
}

/**
 * Checks the inactivity limit and refreshes the heartbeat. Returns false when the session
 * must end (idle > 30 days, or tokens revoked by "sign out everywhere").
 */
async function checkSession(user: User): Promise<boolean> {
  const {
    clients: { db },
    store: { doc, getDoc, setDoc, serverTimestamp, Timestamp },
  } = await loadFirebase();
  try {
    // Fails with auth/user-token-expired once the refresh token was revoked.
    await user.getIdToken(true);
  } catch (err) {
    const code = (err as { code?: string }).code ?? '';
    if (
      code === 'auth/user-token-expired' ||
      code === 'auth/user-disabled' ||
      code === 'auth/invalid-refresh-token'
    )
      return false;
    return true; // offline: keep the session, try again next visit
  }
  try {
    const ref = doc(db, 'sessions', user.uid);
    const snap = await getDoc(ref);
    const last = snap.data()?.lastSeenAt;
    const action = heartbeatAction(last instanceof Timestamp ? last.toMillis() : null, Date.now());
    if (action === 'expire') return false;
    if (action === 'write') await setDoc(ref, { lastSeenAt: serverTimestamp() });
  } catch {
    // Heartbeat problems never lock the customer out.
  }
  return true;
}

/** "خروج من كل الأجهزة": revokes every device on the server, then signs out here. */
export async function signOutEverywhere(): Promise<void> {
  const { clients, auth, callFn } = await loadFirebase();
  await callFn<object, { ok: true }>('signOutEverywhere', {});
  await auth.signOut(clients.auth);
}

const SessionContext = createContext<Session>({ status: 'loading' });

export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session>({ status: 'loading' });

  useEffect(() => {
    let stopProfile: (() => void) | undefined;
    let stopAuth: (() => void) | undefined;
    let cancelled = false;

    void loadFirebase().then(({ clients, auth: authApi, store }) => {
      if (cancelled) return;
      const { auth, db } = clients;
      const { onAuthStateChanged, signOut } = authApi;
      const { doc, onSnapshot } = store;
      stopAuth = onAuthStateChanged(auth, (user) => {
        stopProfile?.();
        stopProfile = undefined;
        if (!user) {
          setSession((prev) =>
            prev.status === 'signed-out' && prev.reason ? prev : { status: 'signed-out' },
          );
          return;
        }
        setSession({ status: 'signed-in', user, profile: null });
        void checkSession(user).then((ok) => {
          if (ok || auth.currentUser?.uid !== user.uid) return;
          setSession({ status: 'signed-out', reason: 'expired' });
          void signOut(auth);
        });
        stopProfile = onSnapshot(
          doc(db, 'users', user.uid),
          (snap) => {
            const profile = snap.exists() ? (snap.data() as CustomerProfile) : null;
            if (profile && profile.isActive === false) {
              setSession({ status: 'signed-out', reason: 'suspended' });
              void signOut(auth);
              return;
            }
            setSession({ status: 'signed-in', user, profile });
          },
          // Rules deny reads once the account is disabled or deleted: treat as signed out.
          () => void signOut(auth),
        );
      });
    });

    return () => {
      cancelled = true;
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
