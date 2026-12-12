import type { NextConfig } from 'next';

/**
 * Security headers (T047) that apply to every response. The Content-Security-Policy is
 * added separately (see src/proxy.ts / the CSP decision in tasks.md T047).
 */
const SECURITY_HEADERS = [
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains; preload' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=(), usb=()' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin-allow-popups' },
];

const nextConfig: NextConfig = {
  // No cacheComponents/PPR: a prerendered static shell can never carry the per-request CSP
  // nonce, which would block scripts on the private pages (T047, verified with next start).
  // Public pages stay static/ISR; private pages are force-dynamic in app/(site)/(private).
  poweredByHeader: false,
  reactStrictMode: true,
  transpilePackages: ['@lf/shared'],
  images: {
    loader: 'custom',
    loaderFile: './src/lib/cloudinary.ts',
  },
  async headers() {
    return [{ source: '/:path*', headers: SECURITY_HEADERS }];
  },
  turbopack: {
    rules: {
      '*.css': {
        loaders: ['@tailwindcss/turbopack'],
        as: '*.css',
      },
    },
  },
};

export default nextConfig;
