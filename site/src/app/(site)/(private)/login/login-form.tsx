'use client';

import { ERROR_MESSAGES_AR } from '@lf/shared';
import { signInWithEmailAndPassword } from 'firebase/auth';
import { AnimatePresence, motion } from 'motion/react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { firebase } from '@/lib/firebase';
import { safeNextPath } from '@/lib/safe-next';
import { useSession } from '@/lib/session';

/** One message for every credential problem, so nobody can learn which emails exist (FR-043). */
export const INVALID_CREDENTIALS = 'بيانات الدخول غير صحيحة';

export function signInErrorMessage(code: string | undefined, message = ''): string {
  // The sign-in blocker (beforeUserSignedIn) refuses suspended profiles with this text.
  if (message.includes('ACCOUNT_SUSPENDED')) return ERROR_MESSAGES_AR.ACCOUNT_SUSPENDED;
  switch (code) {
    case 'auth/too-many-requests':
      return ERROR_MESSAGES_AR.RATE_LIMITED;
    case 'auth/user-disabled':
      return ERROR_MESSAGES_AR.ACCOUNT_SUSPENDED;
    case 'auth/network-request-failed':
      return ERROR_MESSAGES_AR.NETWORK;
    default:
      return INVALID_CREDENTIALS;
  }
}

export function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const session = useSession();
  const next = safeNextPath(params.get('next'));
  const suspended = params.get('suspended') === '1';
  const expired = params.get('expired') === '1';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(
    suspended
      ? ERROR_MESSAGES_AR.ACCOUNT_SUSPENDED
      : expired
        ? 'عدّى أكتر من 30 يوم من آخر زيارة، فخرّجناك للأمان. سجّل دخول تاني.'
        : null,
  );

  // Already signed in (session remembered): go straight on.
  useEffect(() => {
    if (session.status === 'signed-in') router.replace(next);
  }, [session.status, next, router]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (pending) return;
    if (!email.trim() || !password) {
      setError(INVALID_CREDENTIALS);
      return;
    }
    setPending(true);
    setError(null);
    try {
      await signInWithEmailAndPassword(firebase().auth, email.trim().toLowerCase(), password);
      router.replace(next);
    } catch (err) {
      const e = err as { code?: string; message?: string };
      setError(signInErrorMessage(e.code, e.message));
      setPassword('');
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
      <AnimatePresence>
        {error ? (
          <motion.p
            role="alert"
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto', x: [0, -6, 6, -3, 0] }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.35 }}
            className="rounded-sm border border-danger/40 bg-danger/10 px-4 py-3 text-sm text-danger"
          >
            {error}
          </motion.p>
        ) : null}
      </AnimatePresence>

      <Input
        label="البريد الإلكتروني"
        type="email"
        dir="ltr"
        autoComplete="username"
        inputMode="email"
        required
        value={email}
        onChange={(e) => setEmail(e.target.value)}
      />
      <Input
        label="كلمة المرور"
        type="password"
        dir="ltr"
        autoComplete="current-password"
        required
        value={password}
        onChange={(e) => setPassword(e.target.value)}
      />

      <div className="-mt-2 text-start">
        <Link href="/reset-password" className="text-sm text-brand-blue-light hover:underline">
          نسيت كلمة المرور؟
        </Link>
      </div>

      <Button type="submit" size="lg" loading={pending}>
        دخول
      </Button>

      <p className="text-center text-sm text-ink-muted">
        أول مرة معانا؟{' '}
        <Link
          href={next === '/' ? '/register' : `/register?next=${encodeURIComponent(next)}`}
          className="font-medium text-brand-orange hover:underline"
        >
          اعمل حساب جديد
        </Link>
      </p>
    </form>
  );
}
