'use client';

import { AnimatePresence, motion } from 'motion/react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

import { BrandMark, BrandName } from '@/components/brand/brand';
import { useCart } from '@/lib/cart';
import { cn } from '@/lib/cn';
import { useSession } from '@/lib/session';

import { MobileNav } from './mobile-nav';
import { NAV_LINKS } from './nav-links';
import { ThemeToggle } from './theme-toggle';

function Logo() {
  return (
    <Link href="/" className="flex min-w-0 items-center gap-2">
      <BrandMark size={40} />
      {/* small phones: the Arabic name only, smaller; from 640px with the English line */}
      <span className="contents sm:hidden">
        <BrandName compact className="text-[13px]" />
      </span>
      <span className="hidden sm:contents">
        <BrandName />
      </span>
    </Link>
  );
}

function CartButton() {
  const { count, addedTick } = useCart();
  return (
    <Link
      href="/cart"
      data-cart-target
      className="relative grid size-11 place-items-center rounded-sm text-ink-muted transition-colors hover:bg-fg/5 hover:text-ink"
      aria-label={count > 0 ? `السلة، فيها ${count} قطعة` : 'السلة فاضية'}
    >
      <svg
        aria-hidden
        viewBox="0 0 24 24"
        className="size-6"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
      >
        <path
          d="M3 4h2l2.4 11.2a2 2 0 0 0 2 1.6h7.7a2 2 0 0 0 2-1.5L21 8H6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="10" cy="20" r="1.3" />
        <circle cx="17" cy="20" r="1.3" />
      </svg>
      <AnimatePresence>
        {count > 0 ? (
          <motion.span
            key={addedTick}
            initial={{ scale: 0.4, opacity: 0 }}
            animate={{ scale: [1.5, 1], opacity: 1 }}
            exit={{ scale: 0.4, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 500, damping: 22 }}
            className="tabular absolute -end-0.5 -top-0.5 grid min-w-5 place-items-center rounded-full bg-brand-orange px-1 text-xs font-bold text-graphite-950"
          >
            {count > 99 ? '99+' : count}
          </motion.span>
        ) : null}
      </AnimatePresence>
    </Link>
  );
}

function AccountMenu() {
  const auth = useSession();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onClick = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (auth.status === 'loading')
    return <div aria-hidden className="skeleton h-10 w-24 rounded-sm" />;

  if (auth.status === 'signed-out') {
    return (
      <Link
        href="/login"
        className="metal-blue rounded-sm px-4 py-2 text-sm font-medium text-white"
      >
        تسجيل الدخول
      </Link>
    );
  }

  const name = auth.profile?.name ?? auth.user.displayName ?? 'حسابي';
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="menu"
        className="glass flex h-10 items-center gap-2 rounded-sm px-3 text-sm"
      >
        <span
          aria-hidden
          className="grid size-6 place-items-center rounded-full bg-brand-blue/30 text-xs font-bold"
        >
          {name.charAt(0)}
        </span>
        <span className="max-w-28 truncate">{name}</span>
      </button>
      <AnimatePresence>
        {open ? (
          <motion.div
            role="menu"
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.15 }}
            className="glass absolute end-0 top-12 z-40 flex w-48 flex-col rounded-sm p-1.5"
          >
            <Link
              role="menuitem"
              href="/account"
              className="rounded-[8px] px-3 py-2 hover:bg-fg/5"
              onClick={() => setOpen(false)}
            >
              حسابي وكشف الحساب
            </Link>
            <Link
              role="menuitem"
              href="/orders"
              className="rounded-[8px] px-3 py-2 hover:bg-fg/5"
              onClick={() => setOpen(false)}
            >
              طلباتي
            </Link>
            <Link
              role="menuitem"
              href="/logout"
              className="rounded-[8px] px-3 py-2 text-danger hover:bg-fg/5"
              onClick={() => setOpen(false)}
            >
              تسجيل الخروج
            </Link>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}

export function Header() {
  const pathname = usePathname();
  return (
    <header className="sticky top-0 z-30 border-b border-hairline bg-graphite-950/70 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 md:px-6">
        <div className="flex min-w-0 items-center gap-8">
          <Logo />
          <nav aria-label="القائمة الرئيسية" className="hidden md:block">
            <ul className="flex items-center gap-1">
              {NAV_LINKS.map((l) => {
                const active = l.href === '/' ? pathname === '/' : pathname.startsWith(l.href);
                return (
                  <li key={l.href}>
                    <Link
                      href={l.href}
                      aria-current={active ? 'page' : undefined}
                      className={cn(
                        'relative rounded-sm px-3 py-2 text-sm transition-colors',
                        active ? 'text-ink' : 'text-ink-muted hover:text-ink',
                      )}
                    >
                      {l.label}
                      {active ? (
                        <motion.span
                          layoutId="nav-underline"
                          className="absolute inset-x-3 -bottom-px h-0.5 rounded-full bg-brand-orange"
                        />
                      ) : null}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>
        </div>
        <div className="flex items-center gap-1 sm:gap-2">
          <ThemeToggle />
          <CartButton />
          <div className="hidden md:block">
            <AccountMenu />
          </div>
          <MobileNav />
        </div>
      </div>
    </header>
  );
}
