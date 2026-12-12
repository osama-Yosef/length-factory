/**
 * Private pages (login, register, cart, orders, account…): always rendered per request,
 * so the proxy's CSP nonce reaches every script (T047) and nothing personal is cached.
 * Keep this list in sync with PRIVATE_PREFIXES in src/lib/csp.ts.
 */
export const dynamic = 'force-dynamic';

export default function PrivateLayout({ children }: LayoutProps<'/'>) {
  return children;
}
