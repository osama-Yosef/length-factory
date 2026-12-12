'use client';

import { RegisterInputSchema } from '@lf/shared';
import { sendPasswordResetEmail } from 'firebase/auth';
import { motion } from 'motion/react';
import Link from 'next/link';
import { useState, type FormEvent } from 'react';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { firebase } from '@/lib/firebase';

/** Shown whether or not the email has an account, so the page cannot reveal who is a customer. */
const SENT =
  'لو البريد ده عليه حساب عندنا، هيوصلك عليه لينك لتغيير كلمة المرور خلال دقايق. بص كمان في الـ Spam.';

export function ResetForm() {
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [sent, setSent] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const parsed = RegisterInputSchema.shape.email.safeParse(email);
    if (!parsed.success) {
      setError('اكتب بريد إلكتروني صحيح.');
      return;
    }
    setPending(true);
    setError(null);
    try {
      await sendPasswordResetEmail(firebase().auth, parsed.data);
    } catch {
      // Deliberately ignored: unknown emails, throttling and the rest all look the same.
    } finally {
      setPending(false);
      setSent(true);
    }
  }

  if (sent) {
    return (
      <motion.div
        initial={{ opacity: 0, scale: 0.96 }}
        animate={{ opacity: 1, scale: 1 }}
        className="flex flex-col gap-5"
        role="status"
      >
        <p className="rounded-sm border border-success/40 bg-success/10 px-4 py-3 text-sm leading-relaxed">
          {SENT}
        </p>
        <Link
          href="/login"
          className="text-center text-sm font-medium text-brand-blue-light hover:underline"
        >
          رجوع لتسجيل الدخول
        </Link>
      </motion.div>
    );
  }

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
      <Input
        label="البريد الإلكتروني"
        type="email"
        dir="ltr"
        inputMode="email"
        autoComplete="email"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        error={error ?? undefined}
        required
      />
      <Button type="submit" size="lg" loading={pending}>
        ابعتلي لينك التغيير
      </Button>
      <Link href="/login" className="text-center text-sm text-ink-muted hover:text-ink">
        افتكرتها؟ ادخل
      </Link>
    </form>
  );
}
