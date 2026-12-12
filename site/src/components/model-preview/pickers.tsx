'use client';

/**
 * T067 — Option pickers. Thickness = segmented control with its price, colours = swatches
 * with names and a "+15 ج" chip for premium colours, quantity = stepper 1..999.
 * Keyboard: arrow keys move within a group (roving tabindex), Space/Enter selects.
 */
import { formatEGP, formatSurcharge, type ColorOption, type ThicknessOption } from '@lf/shared';
import { motion } from 'motion/react';
import { useId, useRef, type KeyboardEvent } from 'react';

import { cn } from '@/lib/cn';

/** Arrow-key navigation for a row of buttons (RTL aware: → moves to the previous item). */
function useRovingKeys<T extends { id: string }>(
  items: T[],
  selectedId: string,
  onSelect: (id: string) => void,
) {
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const rtl = getComputedStyle(e.currentTarget).direction === 'rtl';
    const forward = rtl ? 'ArrowLeft' : 'ArrowRight';
    const back = rtl ? 'ArrowRight' : 'ArrowLeft';
    let next = -1;
    if (e.key === forward || e.key === 'ArrowDown') next = (index + 1) % items.length;
    else if (e.key === back || e.key === 'ArrowUp')
      next = (index - 1 + items.length) % items.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = items.length - 1;
    if (next < 0) return;
    e.preventDefault();
    refs.current[next]?.focus();
    onSelect(items[next]!.id);
  };
  const tabIndexFor = (id: string, i: number) =>
    id === selectedId || (!items.some((x) => x.id === selectedId) && i === 0) ? 0 : -1;
  return { refs, onKeyDown, tabIndexFor };
}

export function ThicknessPicker({
  options,
  value,
  onChange,
}: {
  options: ThicknessOption[];
  value: string;
  onChange: (id: string) => void;
}) {
  const labelId = useId();
  const layoutId = useId();
  const { refs, onKeyDown, tabIndexFor } = useRovingKeys(options, value, onChange);
  return (
    <fieldset className="flex flex-col gap-2.5">
      <legend id={labelId} className="mb-2.5 text-sm font-medium text-ink-muted">
        التخانة
      </legend>
      <div
        role="group"
        aria-labelledby={labelId}
        className="glass flex flex-wrap gap-1 rounded-sm p-1"
      >
        {options.map((t, i) => {
          const selected = t.id === value;
          return (
            <button
              key={t.id}
              ref={(el) => {
                refs.current[i] = el;
              }}
              type="button"
              aria-pressed={selected}
              tabIndex={tabIndexFor(t.id, i)}
              onKeyDown={(e) => onKeyDown(e, i)}
              onClick={() => onChange(t.id)}
              className={cn(
                'relative flex min-w-24 flex-1 flex-col items-center rounded-[10px] px-3 py-2 transition-colors',
                selected ? 'text-white' : 'text-ink-muted hover:text-ink',
              )}
            >
              {selected ? (
                <motion.span
                  layoutId={layoutId}
                  className="metal-blue absolute inset-0 -z-0 rounded-[10px]"
                  transition={{ type: 'spring', stiffness: 500, damping: 38 }}
                />
              ) : null}
              <span className="relative font-display text-base font-bold">{t.label}</span>
              <span className="tabular relative text-xs opacity-90">{formatEGP(t.priceCents)}</span>
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

export function ColorPicker({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: ColorOption[];
  value: string;
  onChange: (id: string) => void;
}) {
  const labelId = useId();
  const { refs, onKeyDown, tabIndexFor } = useRovingKeys(options, value, onChange);
  const selected = options.find((c) => c.id === value);
  return (
    <fieldset className="flex flex-col gap-2.5">
      <legend
        id={labelId}
        className="mb-2.5 flex items-baseline gap-2 text-sm font-medium text-ink-muted"
      >
        {label}
        {selected ? <span className="text-ink">{selected.name}</span> : null}
      </legend>
      <div role="group" aria-labelledby={labelId} className="flex flex-wrap gap-2.5">
        {options.map((c, i) => {
          const isSelected = c.id === value;
          return (
            <button
              key={c.id}
              ref={(el) => {
                refs.current[i] = el;
              }}
              type="button"
              aria-pressed={isSelected}
              aria-label={
                c.surchargeCents > 0 ? `${c.name}، ${formatSurcharge(c.surchargeCents)}` : c.name
              }
              title={c.name}
              tabIndex={tabIndexFor(c.id, i)}
              onKeyDown={(e) => onKeyDown(e, i)}
              onClick={() => onChange(c.id)}
              className="group relative flex flex-col items-center gap-1"
            >
              <span
                className={cn(
                  'grid size-11 place-items-center rounded-full border transition-[transform,box-shadow] duration-200',
                  isSelected
                    ? 'scale-110 border-white shadow-[0_0_0_3px_var(--color-brand-blue-light)]'
                    : 'border-white/20 group-hover:scale-105',
                )}
                style={{ backgroundColor: c.hex }}
              >
                {isSelected ? (
                  <motion.svg
                    initial={{ scale: 0 }}
                    animate={{ scale: 1 }}
                    viewBox="0 0 24 24"
                    className="size-5 drop-shadow"
                    fill="none"
                    stroke={isLight(c.hex) ? '#111' : '#fff'}
                    strokeWidth="3"
                    aria-hidden
                  >
                    <path d="M5 12.5l4.5 4.5L19 7.5" strokeLinecap="round" strokeLinejoin="round" />
                  </motion.svg>
                ) : null}
              </span>
              {c.surchargeCents > 0 ? (
                <span className="tabular rounded-full bg-brand-orange/15 px-1.5 text-[11px] font-medium text-brand-orange">
                  {formatSurcharge(c.surchargeCents)}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

function isLight(hex: string): boolean {
  const n = Number.parseInt(hex.slice(1), 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return 0.299 * r + 0.587 * g + 0.114 * b > 170;
}

export function QuantityStepper({
  value,
  onChange,
  min = 1,
  max = 999,
}: {
  value: number;
  onChange: (n: number) => void;
  min?: number;
  max?: number;
}) {
  const id = useId();
  const clamp = (n: number) =>
    Math.min(max, Math.max(min, Number.isFinite(n) ? Math.trunc(n) : min));
  const btn =
    'grid size-11 place-items-center text-xl text-ink-muted transition-colors hover:text-ink disabled:opacity-40';
  return (
    <div className="flex flex-col gap-2.5">
      <label htmlFor={id} className="text-sm font-medium text-ink-muted">
        الكمية
      </label>
      <div className="glass inline-flex w-fit items-center rounded-sm">
        <button
          type="button"
          className={btn}
          onClick={() => onChange(clamp(value + 1))}
          disabled={value >= max}
          aria-label="زوّد واحد"
        >
          +
        </button>
        <input
          id={id}
          type="number"
          inputMode="numeric"
          min={min}
          max={max}
          value={value}
          onChange={(e) => onChange(clamp(Number(e.target.value)))}
          className="tabular h-11 w-16 bg-transparent text-center text-lg font-bold [appearance:textfield] focus:outline-none [&::-webkit-inner-spin-button]:appearance-none"
        />
        <button
          type="button"
          className={btn}
          onClick={() => onChange(clamp(value - 1))}
          disabled={value <= min}
          aria-label="قلّل واحد"
        >
          −
        </button>
      </div>
    </div>
  );
}
