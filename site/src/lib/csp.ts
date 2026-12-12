/**
 * T047 — Hybrid Content-Security-Policy (decision recorded in tasks.md T047):
 *
 *  - PRIVATE pages (login, register, cart, orders, account…) get a strict policy with a
 *    fresh nonce per request. These pages show personal data and are rendered per request
 *    anyway, so the nonce costs nothing. Each of them must render dynamically
 *    (`await connection()` or reading cookies/headers) so Next.js can stamp the nonce.
 *  - PUBLIC pages (home, models, offers) stay static and fast. Their policy has no nonce
 *    (Next's inline bootstrap scripts need 'unsafe-inline' there), but it still blocks
 *    framing, plugins, foreign scripts, foreign form targets and foreign connections.
 *
 * Pure functions so they can be unit-tested; `src/proxy.ts` applies them.
 */

/** Path prefixes rendered with the strict nonce policy. */
export const PRIVATE_PREFIXES = [
  '/login',
  '/register',
  '/reset-password',
  '/logout',
  '/cart',
  '/checkout',
  '/orders',
  '/account',
] as const;

export function isPrivatePath(pathname: string): boolean {
  return PRIVATE_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

export interface CspOptions {
  /** present → strict policy for a private page */
  nonce?: string;
  isDev: boolean;
  /** local Firebase emulators (http://127.0.0.1:*) */
  useEmulators: boolean;
  /** Firebase auth domain, e.g. length-factory.firebaseapp.com */
  authDomain?: string;
  functionsRegion?: string;
  projectId?: string;
}

/** Hosts the site legitimately talks to (Firebase, App Check, reCAPTCHA, Cloudinary). */
function connectSources(o: CspOptions): string[] {
  const src = [
    "'self'",
    'https://firestore.googleapis.com',
    'https://identitytoolkit.googleapis.com',
    'https://securetoken.googleapis.com',
    'https://firebaseinstallations.googleapis.com',
    'https://content-firebaseappcheck.googleapis.com',
    'https://www.google.com',
  ];
  if (o.projectId)
    src.push(`https://${o.functionsRegion ?? 'europe-west1'}-${o.projectId}.cloudfunctions.net`);
  if (o.useEmulators)
    src.push('http://127.0.0.1:*', 'http://localhost:*', 'ws://127.0.0.1:*', 'ws://localhost:*');
  if (o.isDev) src.push('ws://localhost:*'); // Next dev HMR
  return [...new Set(src)];
}

const RECAPTCHA_SCRIPTS = ['https://www.google.com', 'https://www.gstatic.com'];

export function buildCsp(o: CspOptions): string {
  const scriptSrc = o.nonce
    ? // 'strict-dynamic' lets reCAPTCHA (loaded by our nonce'd code) load its own scripts;
      // the host list is only a fallback for very old browsers.
      ["'self'", `'nonce-${o.nonce}'`, "'strict-dynamic'", ...RECAPTCHA_SCRIPTS]
    : ["'self'", "'unsafe-inline'", ...RECAPTCHA_SCRIPTS];
  if (o.isDev) scriptSrc.push("'unsafe-eval'"); // React dev tooling only

  const frameSrc = ['https://www.google.com', 'https://recaptcha.google.com'];
  if (o.authDomain) frameSrc.push(`https://${o.authDomain}`);

  const directives: Record<string, string[]> = {
    'default-src': ["'self'"],
    'script-src': scriptSrc,
    // Inline style attributes come from Motion animations; nonces cannot cover attributes.
    'style-src': ["'self'", "'unsafe-inline'"],
    'img-src': ["'self'", 'data:', 'blob:', 'https://res.cloudinary.com'],
    'font-src': ["'self'"],
    'connect-src': connectSources(o),
    'frame-src': frameSrc,
    'worker-src': ["'self'", 'blob:'],
    'manifest-src': ["'self'"],
    'object-src': ["'none'"],
    'base-uri': ["'self'"],
    'form-action': ["'self'"],
    'frame-ancestors': ["'none'"],
  };

  const parts = Object.entries(directives).map(([k, v]) => `${k} ${v.join(' ')}`);
  // Would rewrite http://127.0.0.1 emulator calls to https in development.
  if (!o.isDev && !o.useEmulators) parts.push('upgrade-insecure-requests');
  return parts.join('; ');
}

/** 128-bit random nonce, base64. Works in the Edge and Node runtimes. */
export function createNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}
