'use client';

import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState } from 'react';

import { useReducedMotionSafe } from '@/components/motion';
import { cn } from '@/lib/cn';
import { applyTheme, currentTheme, storedTheme, systemTheme, type Theme } from '@/lib/theme';

/** ☀️ / 🌙 switch. Follows the device until the visitor picks one. */
export function ThemeToggle({
  className,
  withLabel = false,
}: {
  className?: string;
  withLabel?: boolean;
}) {
  const [theme, setTheme] = useState<Theme | null>(null);
  const { reduce } = useReducedMotionSafe();

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read what the boot script set
    setTheme(currentTheme());
    const mq = matchMedia('(prefers-color-scheme: light)');
    const onChange = () => {
      if (storedTheme()) return;
      const next = systemTheme();
      applyTheme(next, false);
      setTheme(next);
    };
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const next: Theme = theme === 'light' ? 'dark' : 'light';
  const label = next === 'light' ? 'الوضع النهاري' : 'الوضع الليلي';

  return (
    <button
      type="button"
      onClick={() => {
        applyTheme(next, true);
        setTheme(next);
      }}
      aria-label={`حوّل لل${label.slice(2)}`}
      title={label}
      className={cn(
        'flex h-11 min-w-11 items-center justify-center gap-2 rounded-sm text-ink-muted transition-colors hover:bg-fg/5 hover:text-ink',
        withLabel && 'px-4',
        className,
      )}
    >
      <span className="relative grid size-6 place-items-center" aria-hidden>
        <AnimatePresence initial={false} mode="wait">
          <motion.svg
            key={theme ?? 'unknown'}
            viewBox="0 0 24 24"
            className="size-6"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            initial={reduce ? false : { rotate: -90, scale: 0.4, opacity: 0 }}
            animate={{ rotate: 0, scale: 1, opacity: 1 }}
            exit={reduce ? { opacity: 0 } : { rotate: 90, scale: 0.4, opacity: 0 }}
            transition={{ duration: 0.2 }}
          >
            {theme === 'light' ? (
              // in light mode, offer the moon
              <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" strokeLinejoin="round" />
            ) : (
              <>
                <circle cx="12" cy="12" r="4" />
                <path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4" />
              </>
            )}
          </motion.svg>
        </AnimatePresence>
      </span>
      {withLabel ? <span>{label}</span> : null}
    </button>
  );
}
