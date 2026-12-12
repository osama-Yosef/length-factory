import type { HTMLAttributes } from 'react';

import { cn } from '@/lib/cn';

export function Card({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn('glass rounded-md p-5 shadow-[0_20px_60px_-30px_rgb(0_0_0/0.8)]', className)}
      {...rest}
    />
  );
}
