/**
 * T046 — Admin SDK for server rendering (catalog, offers). Server-only: importing this
 * from a Client Component fails the build, so credentials can never reach the browser.
 * On App Hosting it uses the backend's service account (Application Default Credentials).
 */
import 'server-only';

import { getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';

const USE_EMULATORS = process.env.NEXT_PUBLIC_USE_EMULATORS === 'true';

if (USE_EMULATORS) {
  process.env.FIRESTORE_EMULATOR_HOST ??= '127.0.0.1:8080';
}

let cached: Firestore | undefined;

export function adminDb(): Firestore {
  if (cached) return cached;
  if (getApps().length === 0) {
    initializeApp({
      projectId: USE_EMULATORS
        ? 'demo-length-factory'
        : process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
    });
  }
  cached = getFirestore();
  return cached;
}
