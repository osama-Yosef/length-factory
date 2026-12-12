import { cn } from '@/lib/cn';

/** Shimmer placeholder; the shimmer stops under prefers-reduced-motion (globals.css). */
export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cn('skeleton rounded-sm', className)} />;
}
