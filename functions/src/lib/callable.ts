/**
 * T032 — Every callable goes through this wrapper:
 *   region europe-west1 · App Check enforced · strict zod input · role check ·
 *   rate limit · errors mapped to safe HttpsErrors (FR-048).
 */
import { onCall, type CallableRequest, type CallableFunction } from 'firebase-functions/https';
import type { SecretParam } from 'firebase-functions/params';
import type { z } from 'zod';

import { AUDIT_SALT } from './audit.js';
import { requireRole, type Caller, type Role } from './auth.js';
import { appError, toHttpsError } from './errors.js';
import { limit } from './rateLimit.js';

export const REGION = 'europe-west1';

/** The emulator has no App Check attestation; production always enforces it. */
const IS_EMULATOR = process.env.FUNCTIONS_EMULATOR === 'true';

export interface SecureCallableOptions<S extends z.ZodType> {
  name: string;
  schema: S;
  /** null = public (e.g. registerCustomer); still behind App Check. */
  role: Role | readonly Role[] | null;
  /** max calls per window, keyed by uid (or IP for public callables). */
  rateLimit?: { max: number; windowSec: number; by?: 'uid' | 'ip' };
  secrets?: SecretParam[];
  /** Replay protection for sensitive public endpoints (registerCustomer). */
  consumeAppCheckToken?: boolean;
  timeoutSeconds?: number;
}

export interface SecureContext {
  caller: Caller | null;
  ip: string | undefined;
  userAgent: string | undefined;
  raw: CallableRequest;
}

export function clientIp(req: CallableRequest): string | undefined {
  const fwd = req.rawRequest?.headers?.['x-forwarded-for'];
  const first = (Array.isArray(fwd) ? fwd[0] : fwd)?.split(',')[0]?.trim();
  return first || req.rawRequest?.ip || undefined;
}

export function secureCallable<S extends z.ZodType, R>(
  opts: SecureCallableOptions<S>,
  handler: (data: z.output<S>, ctx: SecureContext) => Promise<R>,
): CallableFunction<unknown, Promise<R>> {
  return onCall(
    {
      region: REGION,
      enforceAppCheck: !IS_EMULATOR,
      consumeAppCheckToken: !IS_EMULATOR && (opts.consumeAppCheckToken ?? false),
      secrets: [AUDIT_SALT, ...(opts.secrets ?? [])],
      timeoutSeconds: opts.timeoutSeconds ?? 30,
      memory: '256MiB',
    },
    async (req) => {
      let caller: Caller | null = null;
      try {
        if (opts.role !== null) caller = await requireRole(req, opts.role);

        const ip = clientIp(req);
        const userAgent = req.rawRequest?.headers?.['user-agent'];
        if (opts.rateLimit) {
          const by = opts.rateLimit.by ?? (caller ? 'uid' : 'ip');
          const who = by === 'uid' ? caller?.uid : ip;
          if (who) {
            await limit(`${opts.name}:${by}:${who}`, opts.rateLimit.max, opts.rateLimit.windowSec, {
              ...(caller ? { actor: { uid: caller.uid, role: caller.profile.role } } : {}),
              ip,
              userAgent,
            });
          }
        }

        const parsed = opts.schema.safeParse(req.data);
        if (!parsed.success) throw appError('INVALID_INPUT');

        return await handler(parsed.data, { caller, ip, userAgent, raw: req });
      } catch (err) {
        throw toHttpsError(err, { fn: opts.name, uid: caller?.uid ?? req.auth?.uid });
      }
    },
  );
}
