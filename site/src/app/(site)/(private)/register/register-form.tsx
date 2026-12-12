'use client';

import { isWeakPassword, PhoneSchema, RegisterInputSchema, text } from '@lf/shared';
import { signInWithEmailAndPassword } from 'firebase/auth';
import { AnimatePresence, motion } from 'motion/react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { z } from 'zod';

import { PasswordMeter } from '@/components/auth/password-meter';
import { useReducedMotionSafe } from '@/components/motion';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { callFn, firebase, toAppError } from '@/lib/firebase';
import { safeNextPath } from '@/lib/safe-next';

type Step = 1 | 2;
type Errors = Partial<Record<'name' | 'phone' | 'email' | 'password' | 'confirm' | 'form', string>>;

const EmailSchema = RegisterInputSchema.shape.email;

function validateStep1(name: string, phone: string): Errors {
  const errors: Errors = {};
  if (!text(2, 60).safeParse(name).success) errors.name = 'اكتب اسمك (من 2 لـ 60 حرف).';
  if (!PhoneSchema.safeParse(phone.trim()).success)
    errors.phone = 'رقم موبايل مصري من 11 رقم، يبدأ بـ 010 أو 011 أو 012 أو 015.';
  return errors;
}

function validateStep2(v: {
  name: string;
  phone: string;
  email: string;
  password: string;
  confirm: string;
}): Errors {
  const errors: Errors = {};
  if (!EmailSchema.safeParse(v.email).success) errors.email = 'اكتب بريد إلكتروني صحيح.';
  if (
    v.password.length < 8 ||
    isWeakPassword(v.password, { email: v.email, name: v.name, phone: v.phone })
  ) {
    errors.password =
      'كلمة المرور ضعيفة. استخدم 8 حروف أو أكتر، وخلّط حروف وأرقام ورموز، ومن غير اسمك أو رقمك.';
  }
  if (v.confirm !== v.password) errors.confirm = 'كلمتين المرور مش زي بعض.';
  return errors;
}

export function RegisterForm() {
  const router = useRouter();
  const params = useSearchParams();
  const next = safeNextPath(params.get('next'), '/models');
  const { reduce } = useReducedMotionSafe();

  const [step, setStep] = useState<Step>(1);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [errors, setErrors] = useState<Errors>({});
  const [pending, setPending] = useState(false);

  function goNext(e: FormEvent) {
    e.preventDefault();
    const errs = validateStep1(name, phone);
    setErrors(errs);
    if (Object.keys(errs).length === 0) setStep(2);
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (pending) return;
    const errs = validateStep2({ name, phone, email, password, confirm });
    setErrors(errs);
    if (Object.keys(errs).length) return;

    const input: z.input<typeof RegisterInputSchema> = {
      name: name.trim(),
      phone: phone.trim(),
      email,
      password,
    };
    const parsed = RegisterInputSchema.safeParse(input);
    if (!parsed.success) {
      setErrors({ form: 'راجع البيانات وجرّب تاني.' });
      return;
    }

    setPending(true);
    try {
      await callFn('registerCustomer', parsed.data);
      await signInWithEmailAndPassword(firebase().auth, parsed.data.email, parsed.data.password);
      router.replace(next);
    } catch (err) {
      const appErr = toAppError(err);
      if (appErr.reason === 'WEAK_PASSWORD' || appErr.reason === 'BREACHED_PASSWORD') {
        setErrors({ password: appErr.message });
      } else if (appErr.reason === 'EMAIL_IN_USE_OR_INVALID') {
        setErrors({ email: appErr.message });
      } else {
        setErrors({ form: appErr.message });
      }
      setPassword('');
      setConfirm('');
    } finally {
      setPending(false);
    }
  }

  const slide = reduce
    ? { initial: false as const, animate: { opacity: 1 }, exit: { opacity: 0 } }
    : {
        initial: { opacity: 0, x: step === 1 ? 40 : -40 },
        animate: { opacity: 1, x: 0 },
        exit: { opacity: 0, x: step === 1 ? -40 : 40 },
      };

  return (
    <div className="flex flex-col gap-6">
      <ol className="flex items-center gap-3 text-sm" aria-label="خطوات إنشاء الحساب">
        {(['بياناتك', 'الدخول'] as const).map((label, i) => {
          const n = (i + 1) as Step;
          const active = step >= n;
          return (
            <li
              key={label}
              className="flex flex-1 items-center gap-2"
              aria-current={step === n ? 'step' : undefined}
            >
              <span
                className={`grid size-7 place-items-center rounded-full text-xs font-bold transition-colors ${active ? 'metal-blue text-white' : 'bg-white/10 text-ink-muted'}`}
              >
                {n}
              </span>
              <span className={active ? 'text-ink' : 'text-ink-muted'}>{label}</span>
              {n === 1 ? (
                <span className="h-px flex-1 overflow-hidden bg-white/10">
                  <motion.span
                    className="block h-full bg-brand-blue-light"
                    initial={false}
                    animate={{ width: step === 2 ? '100%' : '0%' }}
                    transition={{ duration: 0.4 }}
                  />
                </span>
              ) : null}
            </li>
          );
        })}
      </ol>

      {errors.form ? (
        <p
          role="alert"
          className="rounded-sm border border-danger/40 bg-danger/10 px-4 py-3 text-sm text-danger"
        >
          {errors.form}
        </p>
      ) : null}

      <AnimatePresence mode="wait" initial={false}>
        {step === 1 ? (
          <motion.form
            key="step1"
            {...slide}
            transition={{ duration: 0.25 }}
            onSubmit={goNext}
            noValidate
            className="flex flex-col gap-5"
          >
            <Input
              label="الاسم"
              autoComplete="name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              error={errors.name}
              required
            />
            <Input
              label="رقم الموبايل"
              type="tel"
              dir="ltr"
              inputMode="numeric"
              autoComplete="tel-national"
              placeholder="01xxxxxxxxx"
              value={phone}
              onChange={(e) => setPhone(e.target.value.replace(/[^\d]/g, '').slice(0, 11))}
              error={errors.phone}
              required
            />
            <Button type="submit" size="lg">
              التالي
            </Button>
          </motion.form>
        ) : (
          <motion.form
            key="step2"
            {...slide}
            transition={{ duration: 0.25 }}
            onSubmit={submit}
            noValidate
            className="flex flex-col gap-5"
          >
            <Input
              label="البريد الإلكتروني"
              type="email"
              dir="ltr"
              inputMode="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              error={errors.email}
              required
            />
            <div className="flex flex-col gap-2">
              <Input
                label="كلمة المرور"
                type="password"
                dir="ltr"
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                error={errors.password}
                required
              />
              <PasswordMeter password={password} context={{ email, name, phone }} />
            </div>
            <Input
              label="أكّد كلمة المرور"
              type="password"
              dir="ltr"
              autoComplete="new-password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              error={errors.confirm}
              required
            />
            <div className="flex gap-3">
              <Button
                type="button"
                variant="secondary"
                size="lg"
                onClick={() => setStep(1)}
                disabled={pending}
              >
                رجوع
              </Button>
              <Button type="submit" size="lg" loading={pending} className="flex-1">
                اعمل الحساب
              </Button>
            </div>
          </motion.form>
        )}
      </AnimatePresence>

      <p className="text-center text-sm text-ink-muted">
        عندك حساب؟{' '}
        <Link
          href={next === '/models' ? '/login' : `/login?next=${encodeURIComponent(next)}`}
          className="font-medium text-brand-orange hover:underline"
        >
          ادخل
        </Link>
      </p>
    </div>
  );
}
