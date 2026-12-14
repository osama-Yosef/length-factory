import type { MetadataRoute } from 'next';

import { getPublishedModels } from '@/lib/catalog';
import { SITE_URL } from '@/lib/site-url';

/** Built with the site (static export): the public pages plus every published model. */
export const dynamic = 'force-static';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const models = await getPublishedModels();
  return [
    { url: `${SITE_URL}/`, changeFrequency: 'weekly', priority: 1 },
    { url: `${SITE_URL}/models`, changeFrequency: 'weekly', priority: 0.9 },
    { url: `${SITE_URL}/offers`, changeFrequency: 'weekly', priority: 0.7 },
    { url: `${SITE_URL}/privacy`, changeFrequency: 'yearly', priority: 0.2 },
    ...models.map((m) => ({
      url: `${SITE_URL}/models/${m.slug}`,
      changeFrequency: 'weekly' as const,
      priority: 0.8,
    })),
  ];
}
