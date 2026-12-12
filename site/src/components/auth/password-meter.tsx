'use client';

import { passwordScore, type PasswordContext } from '@lf/shared';
import { motion } from 'motion/react';

const LEVELS = [
  { label: 'ضعيفة جداً', color: 'bg-danger' },
  { label: 'ضعيفة', color: 'bg-danger' },
  { label: 'مقبولة', color: 'bg-warning' },
  { label: 'كويسة', color: 'bg-brand-blue-light' },
  { label: 'قوية', color: 'bg-success' },
] as const;

/** Same rules as the server (`isWeakPassword` in @lf/shared); the server still decides. */
export function PasswordMeter({
  password,
  context,
}: {
  password: string;
  context?: PasswordContext;
}) {
  const score = passwordScore(password, context);
  const level = LEVELS[score];
  return (
    <div className="flex flex-col gap-1.5" aria-live="polite">
      <div className="flex gap-1.5" aria-hidden>
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/10">
            <motion.div
              className={`h-full ${level.color}`}
              initial={false}
              animate={{ width: password && score >= i ? '100%' : '0%' }}
              transition={{ duration: 0.25, ease: 'easeOut' }}
            />
          </div>
        ))}
      </div>
      {password ? (
        <p className="text-xs text-ink-muted">
          قوة كلمة المرور: <span className="font-medium text-ink">{level.label}</span>
          {score < 2 ? ' — استخدم 8 حروف أو أكتر، وخلّط حروف وأرقام ورموز.' : null}
        </p>
      ) : null}
    </div>
  );
}
