/** Reads a customer profile for the admin account callables (NOT_FOUND for anyone else). */
import { db } from './db.js';
import { appError } from './errors.js';

export async function requireCustomerRef(uid: string) {
  const ref = db().doc(`users/${uid}`);
  const snap = await ref.get();
  if (!snap.exists || snap.get('role') !== 'customer') throw appError('NOT_FOUND');
  return ref;
}
