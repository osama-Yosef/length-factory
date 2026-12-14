import type { Metadata, Viewport } from 'next';
import { Cairo, IBM_Plex_Sans_Arabic } from 'next/font/google';

import { Providers } from '@/components/providers';
import { SITE_URL } from '@/lib/site-url';
import { THEME_BOOT } from '@/lib/theme';

import './globals.css';

const cairo = Cairo({
  subsets: ['arabic', 'latin'],
  weight: ['700', '800'],
  variable: '--font-cairo',
  display: 'swap',
  // Headings only. Not preloaded: on a slow connection the preloaded fonts went ahead of
  // the product image (the LCP) and delayed it by about a second (T124). It swaps in just after.
  preload: false,
});

const plexArabic = IBM_Plex_Sans_Arabic({
  subsets: ['arabic', 'latin'],
  weight: ['400', '500'],
  variable: '--font-plex-arabic',
  display: 'swap',
});

/** Google Search Console "HTML tag" code (the content="…" value only), set on Cloudflare Pages. */
const GOOGLE_VERIFICATION = process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION;

export const metadata: Metadata = {
  // Absolute base for canonical and Open Graph URLs.
  metadataBase: new URL(SITE_URL),
  ...(GOOGLE_VERIFICATION ? { verification: { google: GOOGLE_VERIFICATION } } : {}),
  title: {
    default: 'أجسام البخار الفردوس | ALFARDOS STEAMBODY',
    template: '%s | أجسام البخار الفردوس',
  },
  description: 'اطلب أجسام مكاوي البخار بالموديل والتخانة واللون اللي يناسبك، مباشرة من المصنع.',
  robots: { index: true, follow: true },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: dark)', color: '#0B0D10' },
    { media: '(prefers-color-scheme: light)', color: '#F4F6F9' },
  ],
  colorScheme: 'dark light',
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html
      lang="ar"
      dir="rtl"
      data-theme="dark"
      className={`${cairo.variable} ${plexArabic.variable}`}
      // The boot script below sets data-theme before React hydrates.
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT }} />
      </head>
      <body className="flex min-h-dvh flex-col">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
