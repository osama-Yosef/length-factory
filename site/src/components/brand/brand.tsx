/**
 * Brand: ALFARDOS STEAMBODY — أجسام البخار الفردوس.
 * The mark (AF + iron + steam) sits on a white plate in both modes, so its navy and
 * steel read the same on the dark and the light background.
 */
import { cn } from '@/lib/cn';

export const BRAND_AR = 'أجسام البخار الفردوس';
export const BRAND_EN = 'ALFARDOS STEAMBODY';

export function BrandMark({ className, size = 40 }: { className?: string; size?: number }) {
  return (
    <span
      className={cn(
        'inline-grid shrink-0 place-items-center rounded-sm bg-white px-1.5 shadow-[0_4px_14px_-6px_var(--shadow-strong)] ring-1 ring-black/5',
        className,
      )}
      style={{ height: size }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- static brand asset, no loader */}
      <img
        src="/brand/mark.webp"
        alt=""
        width={192}
        height={96}
        style={{ height: size - 6, width: 'auto' }}
        decoding="async"
      />
    </span>
  );
}

export function BrandName({
  className,
  compact = false,
}: {
  className?: string;
  compact?: boolean;
}) {
  if (compact) {
    // Narrow screens: two short lines, so the header keeps room for its buttons.
    return (
      <span className={cn('flex flex-col font-display font-extrabold leading-[1.15]', className)}>
        <span className="metal-text">أجسام البخار</span>
        <span className="text-brand-orange">الفردوس</span>
      </span>
    );
  }
  return (
    <span className={cn('flex flex-col leading-tight', className)}>
      <span className="font-display text-base font-extrabold sm:text-lg">
        <span className="metal-text">أجسام البخار</span>{' '}
        <span className="text-brand-orange">الفردوس</span>
      </span>
      <span
        dir="ltr"
        className="text-end text-[10px] font-semibold tracking-[0.22em] text-ink-faint"
      >
        {BRAND_EN}
      </span>
    </span>
  );
}

/** The full logo (mark + English + Arabic plate), framed on white. */
export function BrandLogo({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        'inline-block rounded-md bg-white p-3 shadow-[0_20px_50px_-30px_var(--shadow-strong)] ring-1 ring-black/5',
        className,
      )}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- static brand asset, no loader */}
      <img
        src="/brand/logo.webp"
        alt={`${BRAND_EN} — ${BRAND_AR}`}
        width={720}
        height={465}
        className="h-auto w-full"
        decoding="async"
      />
    </span>
  );
}
