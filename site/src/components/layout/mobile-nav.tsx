'use client';

import { AnimatePresence, motion } from 'motion/react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

import { useSession } from '@/lib/session';

import { NAV_LINKS } from './nav-links';

/** Bottom sheet navigation for phones; closes on Escape, backdrop, swipe down or link click. */
export function MobileNav() {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const auth = useSession();
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [open]);

  return (
    <div className="md:hidden">
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="فتح القائمة"
        aria-expanded={open}
        className="grid size-11 place-items-center rounded-sm text-ink-muted hover:bg-white/5"
      >
        <svg
          aria-hidden
          viewBox="0 0 24 24"
          className="size-6"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
        >
          <path d="M4 7h16M4 12h16M4 17h10" strokeLinecap="round" />
        </svg>
      </button>

      <AnimatePresence>
        {open ? (
          <>
            <motion.div
              key="backdrop"
              aria-hidden
              className="fixed inset-0 z-40 bg-black/60"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setOpen(false)}
            />
            <motion.div
              key="sheet"
              role="dialog"
              aria-modal="true"
              aria-label="القائمة"
              className="glass fixed inset-x-0 bottom-0 z-50 rounded-t-lg px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-3"
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={{ type: 'spring', stiffness: 380, damping: 36 }}
              drag="y"
              dragConstraints={{ top: 0, bottom: 0 }}
              dragElastic={{ top: 0, bottom: 0.4 }}
              onDragEnd={(_, info) => info.offset.y > 80 && setOpen(false)}
            >
              <div aria-hidden className="mx-auto mb-4 h-1.5 w-12 rounded-full bg-white/20" />
              <nav aria-label="القائمة الرئيسية">
                <ul className="flex flex-col gap-1">
                  {NAV_LINKS.map((l) => (
                    <li key={l.href}>
                      <Link
                        href={l.href}
                        onClick={() => setOpen(false)}
                        aria-current={pathname === l.href ? 'page' : undefined}
                        className="block rounded-sm px-4 py-3.5 text-lg hover:bg-white/5 aria-[current=page]:text-brand-orange"
                      >
                        {l.label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </nav>
              <div className="mt-4 flex gap-2 border-t border-hairline pt-4">
                {auth.status === 'signed-in' ? (
                  <Link
                    href="/logout"
                    onClick={() => setOpen(false)}
                    className="flex-1 rounded-sm px-4 py-3 text-center text-danger hover:bg-white/5"
                  >
                    تسجيل الخروج
                  </Link>
                ) : (
                  <Link
                    href="/login"
                    onClick={() => setOpen(false)}
                    className="metal-blue flex-1 rounded-sm px-4 py-3 text-center font-medium text-white"
                  >
                    تسجيل الدخول
                  </Link>
                )}
                <button
                  ref={closeRef}
                  type="button"
                  onClick={() => setOpen(false)}
                  className="rounded-sm px-4 py-3 text-ink-muted hover:bg-white/5"
                >
                  إغلاق
                </button>
              </div>
            </motion.div>
          </>
        ) : null}
      </AnimatePresence>
    </div>
  );
}
