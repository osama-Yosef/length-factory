'use client';

/**
 * T140 — Customer sign-up from the browser (Spark plan: no `registerCustomer` function).
 *  1. weak and breached passwords are refused before anything is created
 *     (Have I Been Pwned, k-anonymity: only 5 hex chars of SHA-1 leave the browser);
 *  2. Firebase Auth creates the account (its own limits stop mass sign-ups; Firebase
 *     email-enumeration protection is on in the console);
 *  3. `users/{uid}` is created by the customer, and the rules force every field:
 *     role 'customer', not verified, zero balance, the token's own email.
 */
import { AppError } from './firebase';

const HIBP_RANGE = 'https://api.pwnedpasswords.com/range/';

async function sha1Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('').toUpperCase();
}

/** True when the password appears in known breaches. Allows sign-up if HIBP is down. */
export async function isBreachedPassword(password: string, fetcher: typeof fetch = fetch): Promise<boolean> {
  const hash = await sha1Hex(password);
  const prefix = hash.slice(0, 5);
  const suffix = hash.slice(5);
  try {
    const res = await fetcher(`${HIBP_RANGE}${prefix}`, {
      headers: { 'Add-Padding': 'true' },
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) return false;
    return (await res.text()).split(/\r?\n/).some((line) => {
      const [s, count] = line.split(':');
      return s === suffix && Number(count) > 0;
    });
  } catch {
    return false;
  }
}

/** Firebase Auth error code → the same safe reasons the old function returned. */
export function signUpErrorReason(code: string | undefined): 'EMAIL_IN_USE_OR_INVALID' | 'WEAK_PASSWORD' | 'RATE_LIMITED' | 'NETWORK' | 'INTERNAL' {
  if (!code) return 'INTERNAL';
  // One answer for "already used" and "invalid", so emails cannot be enumerated.
  if (code.startsWith('auth/email') || code === 'auth/invalid-email') return 'EMAIL_IN_USE_OR_INVALID';
  if (code === 'auth/weak-password' || code === 'auth/password-does-not-meet-requirements') return 'WEAK_PASSWORD';
  if (code === 'auth/too-many-requests') return 'RATE_LIMITED';
  if (code === 'auth/network-request-failed') return 'NETWORK';
  return 'INTERNAL';
}

export async function registerCustomer(input: {
  name: string;
  phone: string;
  email: string;
  password: string;
}): Promise<void> {
  if (await isBreachedPassword(input.password)) throw new AppError('BREACHED_PASSWORD');
  const [{ firebase }, authApi, store] = await Promise.all([
    import('./firebase'),
    import('firebase/auth'),
    import('firebase/firestore'),
  ]);
  const { auth, db } = firebase();
  let uid: string;
  try {
    const cred = await authApi.createUserWithEmailAndPassword(auth, input.email, input.password);
    uid = cred.user.uid;
  } catch (err) {
    throw new AppError(signUpErrorReason((err as { code?: string }).code));
  }
  const profile = {
    name: input.name,
    phone: input.phone,
    email: input.email,
    role: 'customer',
    isActive: true,
    verified: false,
    balanceCents: 0,
    totalChargedCents: 0,
    totalPaidCents: 0,
    pendingOrders: 0,
  };
  // One retry: a dropped connection right after creating the account must not leave it
  // without a profile.
  for (let attempt = 0; ; attempt++) {
    try {
      await store.setDoc(store.doc(db, 'users', uid), { ...profile, createdAt: store.serverTimestamp() });
      return;
    } catch (err) {
      if (attempt >= 1) throw new AppError('INTERNAL', undefined, { cause: String(err) });
    }
  }
}
