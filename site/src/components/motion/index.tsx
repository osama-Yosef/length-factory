'use client';

/**
 * T044 — Motion primitives. Every one of them is a no-op under prefers-reduced-motion (FR-053):
 * content shows instantly, numbers jump to their final value, nothing slides.
 */
import { animate, motion, useInView } from 'motion/react';
import {
  Children,
  ViewTransition,
  useEffect,
  useRef,
  useSyncExternalStore,
  type ReactNode,
} from 'react';

const REDUCE_QUERY = '(prefers-reduced-motion: reduce)';

function subscribeReduce(cb: () => void) {
  const mq = window.matchMedia(REDUCE_QUERY);
  mq.addEventListener('change', cb);
  return () => mq.removeEventListener('change', cb);
}

/**
 * `reduce` is true when the user prefers reduced motion.
 * Hydration-safe: the server and the first client render both assume `false`, so the
 * markup matches; the real preference is applied right after hydration.
 */
export function useReducedMotionSafe(): { reduce: boolean } {
  const reduce = useSyncExternalStore(
    subscribeReduce,
    () => window.matchMedia(REDUCE_QUERY).matches,
    () => false,
  );
  return { reduce };
}

/**
 * Route-level crossfade through React's <ViewTransition> (browser View Transitions API).
 * Browsers without support just render normally; reduced motion is handled in globals.css.
 */
export function PageTransition({ children }: { children: ReactNode }) {
  return <ViewTransition default="auto">{children}</ViewTransition>;
}

const EASE = [0.2, 0.8, 0.2, 1] as const;

/** Fades children up as they enter the viewport, staggered. */
export function Reveal({
  children,
  stagger = 0.06,
  className,
}: {
  children: ReactNode;
  stagger?: number;
  className?: string;
}) {
  const { reduce } = useReducedMotionSafe();
  const items = Children.toArray(children);

  return (
    <motion.div
      className={className}
      initial={reduce ? 'shown' : 'hidden'}
      whileInView="shown"
      viewport={{ once: true, margin: '0px 0px -10% 0px' }}
      variants={{ shown: { transition: { staggerChildren: stagger } } }}
    >
      {items.map((child, i) => (
        <motion.div
          key={i}
          variants={{
            hidden: { opacity: 0, y: 18 },
            shown: { opacity: 1, y: 0, transition: { duration: 0.4, ease: EASE } },
          }}
        >
          {child}
        </motion.div>
      ))}
    </motion.div>
  );
}

/**
 * Animates a number from its previous value to `value` (prices, totals, counts).
 * Writes straight to the DOM on each frame, so React does not re-render 60×/s.
 */
export function CountUp({
  value,
  format = (n) => String(Math.round(n)),
  duration = 0.4,
  className,
}: {
  value: number;
  format?: (n: number) => string;
  duration?: number;
  className?: string;
}) {
  const { reduce } = useReducedMotionSafe();
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true });
  const prev = useRef(value);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const from = prev.current;
    prev.current = value;
    if (reduce || !inView || from === value) {
      el.textContent = format(value);
      return;
    }
    const controls = animate(from, value, {
      duration,
      ease: EASE,
      onUpdate: (n) => {
        el.textContent = format(n);
      },
    });
    return () => controls.stop();
  }, [value, reduce, inView, duration, format]);

  return (
    <span ref={ref} className={className ? `tabular ${className}` : 'tabular'} aria-live="polite">
      {format(value)}
    </span>
  );
}
