'use client';

import { motion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';

import { useReducedMotionSafe } from '@/components/motion';
import { Badge } from '@/components/ui/badge';
import { statusLabel, statusTone, type CustomerOrder } from '@/lib/orders';

/** The customer-facing status. When it changes live, the badge pops in with a light sweep. */
export function StatusBadge({
  order,
  className,
}: {
  order: Pick<CustomerOrder, 'status' | 'production'>;
  className?: string;
}) {
  const label = statusLabel(order);
  const { reduce } = useReducedMotionSafe();
  const first = useRef(label);
  const [changed, setChanged] = useState(false);

  useEffect(() => {
    if (label === first.current) return;
    first.current = label;
    setChanged(true);
    const t = setTimeout(() => setChanged(false), 1900);
    return () => clearTimeout(t);
  }, [label]);

  return (
    <motion.span
      key={label}
      initial={changed && !reduce ? { scale: 0.85, opacity: 0 } : false}
      animate={{ scale: 1, opacity: 1 }}
      transition={{ type: 'spring', stiffness: 420, damping: 24 }}
      className="inline-flex"
    >
      <Badge
        tone={statusTone(order.status)}
        className={`relative overflow-hidden text-sm ${className ?? ''}`}
        aria-live="polite"
      >
        {changed && !reduce ? (
          <span aria-hidden className="badge-shine pointer-events-none absolute inset-0" />
        ) : null}
        {label}
      </Badge>
    </motion.span>
  );
}
