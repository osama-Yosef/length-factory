import type { MetadataRoute } from 'next';

import { SITE_URL } from '@/lib/site-url';

export const dynamic = 'force-static';

/** Customer pages are `noindex` too; keeping crawlers out of them saves crawl budget. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: '*',
      allow: '/',
      disallow: [
        '/account',
        '/cart',
        '/orders',
        '/login',
        '/logout',
        '/register',
        '/reset-password',
      ],
    },
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
