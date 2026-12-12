/**
 * T028 — Identity checks for callables. The role always comes from `users/{uid}`
 * (never from the client), and suspended accounts are rejected everywhere.
 */
import type { CallableRequest } from 'firebase-functions/https';

import { db } from './db.js';
import { appError } from './errors.js';

export type Role = 'admin' | 'worker' | 'customer';

export interface UserProfile {
  name: string;
  phone: string;
  email?: string;
  role: Role;
  isActive: boolean;
  verified?: boolean;
  balanceCents?: number;
  totalChargedCents?: number;
  totalPaidCents?: number;
}

export interface Caller {
  uid: string;
  profile: UserProfile;
}

export async function requireUser(request: Pick<CallableRequest, 'auth'>): Promise<Caller> {
  const uid = request.auth?.uid;
  if (!uid) throw appError('UNAUTHENTICATED');
  const snap = await db().doc(`users/${uid}`).get();
  if (!snap.exists) throw appError('FORBIDDEN');
  const profile = snap.data() as UserProfile;
  if (profile.isActive !== true) throw appError('ACCOUNT_SUSPENDED');
  return { uid, profile };
}

export async function requireRole(
  request: Pick<CallableRequest, 'auth'>,
  roles: Role | readonly Role[],
): Promise<Caller> {
  const caller = await requireUser(request);
  const allowed = typeof roles === 'string' ? [roles] : roles;
  if (!allowed.includes(caller.profile.role)) throw appError('FORBIDDEN');
  return caller;
}

/** `{uid, name, role}` snapshot stored on ledger entries and production steps. */
export const actorOf = (c: Caller) => ({ uid: c.uid, name: c.profile.name, role: c.profile.role });
