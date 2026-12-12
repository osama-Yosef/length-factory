/**
 * T047 / T142 — Content-Security-Policy for the static site (Spark plan, research R16).
 *
 * The site is plain files on Cloudflare Pages, so there is no per-request nonce. Instead:
 *  - `scripts/csp-hashes.mjs` runs after `next build`, hashes every inline <script> of each
 *    HTML page and puts a strict policy in that page's <head> (`buildCsp({ hashes })`):
 *    only our own files, those exact inline scripts, and reCAPTCHA.
 *  - `public/_headers` sends a baseline policy on every response (`buildCsp({})`) for what a
 *    <meta> policy cannot do: frame-ancestors, and files that are not HTML.
 * Browsers enforce both, so the stricter one wins for scripts.
 *
 * Pure functions so they can be unit-tested; the build script imports this file.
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
  /** present → strict per-page policy: exactly these inline scripts ('sha256-…' values) */
  hashes?: string[];
  /** the <meta> form: drops directives browsers ignore there (frame-ancestors…) */
  meta?: boolean;
  isDev: boolean;
  /** local Firebase emulators (http://127.0.0.1:*) */
  useEmulators: boolean;
  /** Firebase auth domain, e.g. length-factory.firebaseapp.com */
  authDomain?: string;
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
  // Breached-password check at sign-up (k-anonymity range API, T140).
  src.push('https://api.pwnedpasswords.com');
  if (o.useEmulators)
    src.push('http://127.0.0.1:*', 'http://localhost:*', 'ws://127.0.0.1:*', 'ws://localhost:*');
  if (o.isDev) src.push('ws://localhost:*'); // Next dev HMR
  return [...new Set(src)];
}

const RECAPTCHA_SCRIPTS = ['https://www.google.com', 'https://www.gstatic.com'];

export function buildCsp(o: CspOptions): string {
  // No 'strict-dynamic': it would also block our own <script src> chunks in the HTML.
  const scriptSrc = o.hashes
    ? ["'self'", ...o.hashes.map((h) => `'${h}'`), ...RECAPTCHA_SCRIPTS]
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

  if (o.meta) {
    // Not allowed in a <meta> policy; the _headers baseline carries them.
    delete directives['frame-ancestors'];
  }
  const parts = Object.entries(directives).map(([k, v]) => `${k} ${v.join(' ')}`);
  // Would rewrite http://127.0.0.1 emulator calls to https in development.
  if (!o.isDev && !o.useEmulators) parts.push('upgrade-insecure-requests');
  return parts.join('; ');
}
