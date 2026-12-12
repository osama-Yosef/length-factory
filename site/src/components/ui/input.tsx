'use client';

import { forwardRef, useId, type InputHTMLAttributes, type SelectHTMLAttributes } from 'react';

import { cn } from '@/lib/cn';

const FIELD =
  'h-12 w-full rounded-sm border border-hairline bg-graphite-900/80 px-4 text-ink placeholder:text-ink-faint ' +
  'transition-colors duration-(--duration-fast) focus:border-brand-blue-light focus:outline-none ' +
  'aria-[invalid=true]:border-danger disabled:opacity-50';

interface FieldProps {
  label: string;
  error?: string;
  hint?: string;
}

function FieldShell({
  id,
  label,
  error,
  hint,
  children,
}: FieldProps & { id: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium text-ink-muted">
        {label}
      </label>
      {children}
      {error ? (
        <p id={`${id}-error`} role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : hint ? (
        <p id={`${id}-hint`} className="text-sm text-ink-faint">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

export const Input = forwardRef<
  HTMLInputElement,
  FieldProps & InputHTMLAttributes<HTMLInputElement>
>(function Input({ label, error, hint, className, id: idProp, ...rest }, ref) {
  const autoId = useId();
  const id = idProp ?? autoId;
  return (
    <FieldShell id={id} label={label} error={error} hint={hint}>
      <input
        ref={ref}
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : hint ? `${id}-hint` : undefined}
        className={cn(FIELD, className)}
        {...rest}
      />
    </FieldShell>
  );
});

export const Select = forwardRef<
  HTMLSelectElement,
  FieldProps & SelectHTMLAttributes<HTMLSelectElement>
>(function Select({ label, error, hint, className, id: idProp, children, ...rest }, ref) {
  const autoId = useId();
  const id = idProp ?? autoId;
  return (
    <FieldShell id={id} label={label} error={error} hint={hint}>
      <select
        ref={ref}
        id={id}
        aria-invalid={error ? true : undefined}
        className={cn(FIELD, 'appearance-none', className)}
        {...rest}
      >
        {children}
      </select>
    </FieldShell>
  );
});
