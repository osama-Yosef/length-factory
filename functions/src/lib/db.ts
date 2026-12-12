import { getFirestore, type Firestore } from 'firebase-admin/firestore';

let cached: Firestore | undefined;

/** Lazily created so tests can initialize the app first. */
export function db(): Firestore {
  cached ??= getFirestore();
  return cached;
}
