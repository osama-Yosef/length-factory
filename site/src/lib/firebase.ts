'use client';

/**
 * T045 — Firebase client for the browser.
 *  - Session survives browser restarts (browserLocalPersistence, FR-002); the 30-day
 *    inactivity limit is enforced on the server via `sessions/{uid}` (FR-003).
 *  - App Check (reCAPTCHA Enterprise) on every request in production; off on the emulators.
 *  - `callFn()` turns any callable error into a safe Arabic message.
 */
import { ERROR_MESSAGES_AR, isErrorReason, type ErrorReason } from '@lf/shared';
import { getApp, getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import { initializeAppCheck, ReCaptchaEnterpriseProvider } from 'firebase/app-check';
import {
  browserLocalPersistence,
  connectAuthEmulator,
  getAuth,
  initializeAuth,
  type Auth,
} from 'firebase/auth';
import { connectFirestoreEmulator, getFirestore, type Firestore } from 'firebase/firestore';
import {
  connectFunctionsEmulator,
  getFunctions,
  httpsCallable,
  type Functions,
} from 'firebase/functions';

const USE_EMULATORS = process.env.NEXT_PUBLIC_USE_EMULATORS === 'true';

const config = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY ?? (USE_EMULATORS ? 'demo-api-key' : ''),
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: USE_EMULATORS ? 'demo-length-factory' : process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  appId: USE_EMULATORS ? '1:000000000000:web:demo' : process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
};

interface Clients {
  app: FirebaseApp;
  auth: Auth;
  db: Firestore;
  functions: Functions;
}

let clients: Clients | undefined;

/** Lazily initialised on first use in the browser (never during SSR). */
export function firebase(): Clients {
  if (typeof window === 'undefined') {
    throw new Error('firebase() is browser-only; use lib/firebase-admin on the server');
  }
  if (clients) return clients;

  const firstInit = getApps().length === 0;
  const app = firstInit ? initializeApp(config) : getApp();

  // App Check has no emulator, and the Functions emulator does not enforce it,
  // so it is only activated against the real project.
  const siteKey = process.env.NEXT_PUBLIC_RECAPTCHA_ENTERPRISE_SITE_KEY;
  if (firstInit && !USE_EMULATORS && siteKey) {
    initializeAppCheck(app, {
      provider: new ReCaptchaEnterpriseProvider(siteKey),
      isTokenAutoRefreshEnabled: true,
    });
  }

  const auth = firstInit
    ? initializeAuth(app, { persistence: browserLocalPersistence })
    : getAuth(app);
  const db = getFirestore(app);
  const functions = getFunctions(app, process.env.NEXT_PUBLIC_FUNCTIONS_REGION ?? 'europe-west1');

  if (firstInit && USE_EMULATORS) {
    connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
    connectFirestoreEmulator(db, '127.0.0.1', 8080);
    connectFunctionsEmulator(functions, '127.0.0.1', 5001);
  }

  clients = { app, auth, db, functions };
  return clients;
}

/** Error thrown by `callFn`: always carries a safe Arabic message for the UI. */
export class AppError extends Error {
  constructor(
    readonly reason: ErrorReason | 'INTERNAL' | 'NETWORK',
    message: string = ERROR_MESSAGES_AR[reason],
    /** Extra data the server chose to return (e.g. new totals with PRICE_CHANGED). */
    readonly details: Record<string, unknown> = {},
  ) {
    super(message);
    this.name = 'AppError';
  }
}

export function toAppError(err: unknown): AppError {
  if (err instanceof AppError) return err;
  const e = err as
    { code?: string; details?: { reason?: unknown } & Record<string, unknown> } | undefined;
  const reason = e?.details?.reason;
  if (isErrorReason(reason)) return new AppError(reason, undefined, e?.details ?? {});
  if (e?.code === 'functions/unavailable' || e?.code === 'functions/deadline-exceeded') {
    return new AppError('NETWORK');
  }
  if (typeof navigator !== 'undefined' && !navigator.onLine) return new AppError('NETWORK');
  return new AppError('INTERNAL');
}

/** Calls a Cloud Function; throws `AppError` with an Arabic message on failure. */
export async function callFn<TIn, TOut>(name: string, input: TIn): Promise<TOut> {
  try {
    const fn = httpsCallable<TIn, TOut>(firebase().functions, name);
    const res = await fn(input);
    return res.data;
  } catch (err) {
    throw toAppError(err);
  }
}
