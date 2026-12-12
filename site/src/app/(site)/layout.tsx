import { Footer } from '@/components/layout/footer';
import { Header } from '@/components/layout/header';
import { PageTransition } from '@/components/motion';
import { OfflineBanner } from '@/components/ui/states';
import { CartProvider } from '@/lib/cart';
import { SessionProvider } from '@/lib/session';

export default function SiteLayout({ children }: LayoutProps<'/'>) {
  return (
    <SessionProvider>
      <CartProvider>
        <OfflineBanner />
        <Header />
        <main id="main" className="flex-1">
          <PageTransition>{children}</PageTransition>
        </main>
        <Footer />
      </CartProvider>
    </SessionProvider>
  );
}
