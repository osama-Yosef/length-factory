import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // T139 — Spark plan: a fully static site on Cloudflare Pages (research R16). Security
  // headers live in public/_headers; scripts/csp-hashes.mjs adds a per-page hash CSP to
  // every HTML file after the build.
  output: 'export',
  poweredByHeader: false,
  reactStrictMode: true,
  transpilePackages: ['@lf/shared'],
  images: {
    loader: 'custom',
    loaderFile: './src/lib/cloudinary.ts',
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
