/**
 * T064 — Where to go after sign-in. Only internal paths are allowed, so `?next=` can never
 * send a customer to another site (open redirect).
 */
export function safeNextPath(next: string | null | undefined, fallback = '/'): string {
  if (!next) return fallback;
  let value: string;
  try {
    value = decodeURIComponent(next).trim();
  } catch {
    return fallback;
  }
  // must be a path on this site: "/x", never "//host", "/\host" or "scheme:"
  if (!value.startsWith('/') || value.startsWith('//') || value.startsWith('/\\')) return fallback;
  if (/[\u0000-\u001f\\]/.test(value)) return fallback;
  try {
    const url = new URL(value, 'https://internal.invalid');
    if (url.origin !== 'https://internal.invalid') return fallback;
    // never bounce back into the auth pages themselves
    if (/^\/(login|register|reset-password|logout)(\/|$)/.test(url.pathname)) return fallback;
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return fallback;
  }
}

/** `/login?next=…` for the page the visitor was trying to open. */
export function loginUrlFor(pathWithSearch: string): string {
  return `/login?next=${encodeURIComponent(safeNextPath(pathWithSearch))}`;
}
