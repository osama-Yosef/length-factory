/**
 * Proxy (Next.js 16's name for middleware): applies the hybrid CSP from `lib/csp.ts`.
 * Private pages get a per-request nonce; Next.js reads it from the request's
 * Content-Security-Policy header and stamps it on its own scripts.
 */
import { NextResponse, type NextRequest } from 'next/server';

import { buildCsp, createNonce, isPrivatePath } from '@/lib/csp';

const BASE = {
  isDev: process.env.NODE_ENV === 'development',
  useEmulators: process.env.NEXT_PUBLIC_USE_EMULATORS === 'true',
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  functionsRegion: process.env.NEXT_PUBLIC_FUNCTIONS_REGION,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
};

export function proxy(request: NextRequest) {
  if (!isPrivatePath(request.nextUrl.pathname)) {
    const response = NextResponse.next();
    response.headers.set('Content-Security-Policy', buildCsp(BASE));
    return response;
  }

  const nonce = createNonce();
  const csp = buildCsp({ ...BASE, nonce });
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-nonce', nonce);
  requestHeaders.set('Content-Security-Policy', csp);

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set('Content-Security-Policy', csp);
  // Personal pages are never stored by shared caches.
  response.headers.set('Cache-Control', 'private, no-store');
  return response;
}

export const config = {
  matcher: [
    {
      // Everything except API routes, build assets, image optimizer and public files.
      source: '/((?!api|_next/static|_next/image|favicon.ico|demo/).*)',
      missing: [
        { type: 'header', key: 'next-router-prefetch' },
        { type: 'header', key: 'purpose', value: 'prefetch' },
      ],
    },
  ],
};
