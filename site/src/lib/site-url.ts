/**
 * The site's public address, for canonical/Open Graph URLs, the sitemap and robots.txt.
 * Set NEXT_PUBLIC_SITE_URL (no trailing slash) on Cloudflare Pages once the domain is live.
 */
export const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL || 'https://length-factory.pages.dev'
).replace(/\/+$/, '');
