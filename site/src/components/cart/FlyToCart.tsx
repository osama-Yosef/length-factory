'use client';

/**
 * T072 — A thumbnail of the product flies from the "add" button to the header cart icon
 * (`[data-cart-target]`), and the badge bounces (header). Uses the Web Animations API on a
 * temporary element, so React does not re-render during the flight.
 * Skipped entirely under prefers-reduced-motion (FR-053).
 */
import { useCallback } from 'react';

import { useReducedMotionSafe } from '@/components/motion';

export function useFlyToCart() {
  const { reduce } = useReducedMotionSafe();

  return useCallback(
    (from: HTMLElement | null, colors: { body: string; accessory: string }) => {
      if (reduce || !from) return;
      const target = Array.from(document.querySelectorAll<HTMLElement>('[data-cart-target]')).find(
        (el) => el.offsetParent !== null,
      );
      if (!target) return;

      const a = from.getBoundingClientRect();
      const b = target.getBoundingClientRect();
      const size = 56;
      const dot = document.createElement('div');
      dot.setAttribute('aria-hidden', 'true');
      Object.assign(dot.style, {
        position: 'fixed',
        zIndex: '100',
        left: `${a.left + a.width / 2 - size / 2}px`,
        top: `${a.top + a.height / 2 - size / 2}px`,
        width: `${size}px`,
        height: `${size}px`,
        borderRadius: '9999px',
        pointerEvents: 'none',
        background: `conic-gradient(${colors.body} 0 70%, ${colors.accessory} 70% 100%)`,
        boxShadow: '0 10px 30px rgb(0 0 0 / .5), inset 0 0 0 3px rgb(255 255 255 / .6)',
      });
      document.body.appendChild(dot);

      const dx = b.left + b.width / 2 - (a.left + a.width / 2);
      const dy = b.top + b.height / 2 - (a.top + a.height / 2);
      const anim = dot.animate(
        [
          { transform: 'translate(0, 0) scale(1)', opacity: 1 },
          {
            transform: `translate(${dx * 0.5}px, ${dy - 120}px) scale(0.8)`,
            opacity: 1,
            offset: 0.5,
          },
          { transform: `translate(${dx}px, ${dy}px) scale(0.25)`, opacity: 0.6 },
        ],
        { duration: 700, easing: 'cubic-bezier(.2,.8,.2,1)' },
      );
      anim.onfinish = () => dot.remove();
      anim.oncancel = () => dot.remove();
    },
    [reduce],
  );
}
