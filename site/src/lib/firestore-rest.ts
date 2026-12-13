/**
 * T139 — Reads one public Firestore document over REST (no SDK, no credentials).
 * Used at build time for the static pages and by the browser for the live catalog.
 * Only documents the rules make public (`publicCatalog/*`, `publicConfig/*`) can be read.
 *
 * With App Check enforced on Firestore every request needs an App Check token:
 *  - browser: from the SDK (reCAPTCHA Enterprise), the same one the session already uses;
 *  - build (Cloudflare Pages): `APP_CHECK_DEBUG_TOKEN`, a debug token registered in the
 *    Firebase console and kept as a Pages build secret, swapped for a short-lived token.
 */

type RestValue =
  | { nullValue: null }
  | { booleanValue: boolean }
  | { integerValue: string }
  | { doubleValue: number }
  | { timestampValue: string }
  | { stringValue: string }
  | { referenceValue: string }
  | { geoPointValue: { latitude: number; longitude: number } }
  | { arrayValue: { values?: RestValue[] } }
  | { mapValue: { fields?: Record<string, RestValue> } };

/** Plain JSON from Firestore's typed REST values; timestamps become epoch millis. */
export function decodeValue(v: RestValue): unknown {
  if ('nullValue' in v) return null;
  if ('booleanValue' in v) return v.booleanValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return Number(v.doubleValue);
  if ('timestampValue' in v) return Date.parse(v.timestampValue);
  if ('stringValue' in v) return v.stringValue;
  if ('referenceValue' in v) return v.referenceValue;
  if ('geoPointValue' in v) return v.geoPointValue;
  if ('arrayValue' in v) return (v.arrayValue.values ?? []).map(decodeValue);
  return decodeFields(v.mapValue.fields ?? {});
}

export function decodeFields(fields: Record<string, RestValue>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(fields).map(([k, val]) => [k, decodeValue(val)]));
}

const USE_EMULATORS = process.env.NEXT_PUBLIC_USE_EMULATORS === 'true';
const PROJECT = USE_EMULATORS
  ? 'demo-length-factory'
  : (process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ?? '');
const BASE = USE_EMULATORS
  ? 'http://127.0.0.1:8080'
  : 'https://firestore.googleapis.com';

let buildToken: Promise<string | null> | undefined;

/** Build time: the debug token swapped for an App Check token (once per build). */
function buildAppCheckToken(): Promise<string | null> {
  buildToken ??= (async () => {
    const debugToken = process.env.APP_CHECK_DEBUG_TOKEN;
    const appId = process.env.NEXT_PUBLIC_FIREBASE_APP_ID;
    const apiKey = process.env.NEXT_PUBLIC_FIREBASE_API_KEY;
    if (!debugToken || !appId || !apiKey) return null;
    const res = await fetch(
      `https://firebaseappcheck.googleapis.com/v1/projects/${PROJECT}/apps/${appId}:exchangeDebugToken?key=${apiKey}`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ debugToken }),
        cache: 'no-store',
      },
    );
    if (!res.ok) throw new Error(`App Check debug token exchange: ${res.status}`);
    return ((await res.json()) as { token: string }).token;
  })();
  return buildToken;
}

async function appCheckHeaders(): Promise<Record<string, string>> {
  if (USE_EMULATORS) return {};
  const token =
    typeof window === 'undefined'
      ? await buildAppCheckToken()
      : await import('./firebase').then((m) => m.appCheckToken()).catch(() => null);
  return token ? { 'X-Firebase-AppCheck': token } : {};
}

/** `null` when the document does not exist. Throws on network or permission errors. */
export async function readPublicDoc(path: string): Promise<Record<string, unknown> | null> {
  const url = `${BASE}/v1/projects/${PROJECT}/databases/(default)/documents/${path}`;
  // Build: a cacheable read keeps the page static. Browser: always the current document.
  const res = await fetch(url, {
    cache: typeof window === 'undefined' ? 'force-cache' : 'no-store',
    headers: await appCheckHeaders(),
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Firestore REST ${path}: ${res.status}`);
  const body = (await res.json()) as { fields?: Record<string, RestValue> };
  return decodeFields(body.fields ?? {});
}
