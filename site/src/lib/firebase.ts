'use client';

/**
 * T045 — Firebase client for the browser.
 *  - Session survives browser restarts (browserLocalPersistence, FR-002); the rules end it
 *    30 days after sign-in (`auth_time`) and after "sign out everywhere" (FR-003, T140).
 *  - App Check (reCAPTCHA Enterprise, free up to 10,000 assessments a month) on every request in production; off
 *    on the emulators. Enforced for Firestore in the Firebase console (T142).
 *  - `toAppError()` turns any Firebase error into a safe Arabic message.
 */
import { ERROR_MESSAGES_AR, type ErrorReason } from '@lf/shared';
import { getApp, getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import { getToken, initializeAppCheck, ReCaptchaEnterpriseProvider, type AppCheck } from 'firebase/app-check';
import {
  browserLocalPersistence,
  connectAuthEmulator,
  getAuth,
  initializeAuth,
  type Auth,
} from 'firebase/auth';
import { connectFirestoreEmulator, getFirestore, type Firestore } from 'firebase/firestore';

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
}

let clients: Clients | undefined;

let appCheck: AppCheck | undefined;

/**
 * The App Check token for requests made without the SDK (the REST catalog read), or null
 * when App Check is not active (emulators, no site key).
 */
export async function appCheckToken(): Promise<string | null> {
  firebase();
  if (!appCheck) return null;
  return (await getToken(appCheck, false)).token;
}

/** Lazily initialised on first use in the browser (never during SSR). */
export function firebase(): Clients {
  if (typeof window === 'undefined') {
    throw new Error('firebase() is browser-only; use lib/firebase-admin on the server');
  }
  if (clients) return clients;

  const firstInit = getApps().length === 0;
  const app = firstInit ? initializeApp(config) : getApp();

  // App Check has no emulator, so it is only activated against the real project.
  const siteKey = process.env.NEXT_PUBLIC_RECAPTCHA_SITE_KEY;
  if (firstInit && !USE_EMULATORS && siteKey) {
    appCheck = initializeAppCheck(app, {
      provider: new ReCaptchaEnterpriseProvider(siteKey),
      isTokenAutoRefreshEnabled: true,
    });
  }

  const auth = firstInit
    ? initializeAuth(app, { persistence: browserLocalPersistence })
    : getAuth(app);
  const db = getFirestore(app);

  if (firstInit && USE_EMULATORS) {
    connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
    connectFirestoreEmulator(db, '127.0.0.1', 8080);
  }

  clients = { app, auth, db };
  return clients;
}

/** An error with a safe Arabic message for the UI. */
export class AppError extends Error {
  constructor(
    readonly reason: ErrorReason | 'INTERNAL' | 'NETWORK',
    message: string = ERROR_MESSAGES_AR[reason],
    /** Extra data for logs; never shown. */
    readonly details: Record<string, unknown> = {},
  ) {
    super(message);
    this.name = 'AppError';
  }
}

export function toAppError(err: unknown): AppError {
  if (err instanceof AppError) return err;
  const code = (err as { code?: string } | undefined)?.code ?? '';
  // Firestore rules said no: suspended, signed out elsewhere, or not allowed.
  if (code === 'permission-denied' || code === 'firestore/permission-denied') return new AppError('FORBIDDEN');
  if (code === 'unauthenticated') return new AppError('UNAUTHENTICATED');
  if (code === 'unavailable' || code === 'deadline-exceeded' || code === 'auth/network-request-failed') {
    return new AppError('NETWORK');
  }
  if (typeof navigator !== 'undefined' && !navigator.onLine) return new AppError('NETWORK');
  return new AppError('INTERNAL');
}
