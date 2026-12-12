'use client';

/**
 * T095 — The customer's account (FR-022…FR-024): a read-only statement (charged / paid /
 * balance), a "settled" celebration when nothing is owed, the history newest first, the
 * editable profile (name and phone only, as firestore.rules allow), and sign-out actions.
 * Everything is live: a payment the factory records shows up within seconds (FR-024).
 */
import { formatEGP, PhoneSchema, text } from '@lf/shared';
import { doc, updateDoc } from 'firebase/firestore';
import { AnimatePresence, motion } from 'motion/react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';

import { CountUp, useReducedMotionSafe } from '@/components/motion';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorState } from '@/components/ui/states';
import { useToast } from '@/components/ui/toast';
import { cn } from '@/lib/cn';
import { firebase, toAppError } from '@/lib/firebase';
import { LEDGER_LABEL, LEDGER_PAGE_SIZE, useLedger, type LedgerEntry } from '@/lib/ledger';
import { formatOrderDate } from '@/lib/orders';
import { signOutEverywhere, useRequireCustomer, type CustomerProfile } from '@/lib/session';

const money = (n: number) => formatEGP(Math.round(n));

export function AccountView() {
  const session = useRequireCustomer();
  if (session.status !== 'signed-in' || !session.profile) return <AccountSkeleton />;
  const { user, profile } = session;

  return (
    <div className="flex flex-col gap-8">
      <Statement profile={profile} />
      <div className="grid gap-8 lg:grid-cols-[1fr_360px]">
        <History uid={user.uid} />
        <div className="flex flex-col gap-6">
          <ProfileForm uid={user.uid} profile={profile} email={user.email ?? profile.email ?? ''} />
          <SignOutCard />
        </div>
      </div>
    </div>
  );
}

// ── Statement ──────────────────────────────────────────────────────────────

function Statement({ profile }: { profile: CustomerProfile }) {
  const charged = profile.totalChargedCents ?? 0;
  const paid = profile.totalPaidCents ?? 0;
  const balance = profile.balanceCents ?? 0;
  const settled = balance <= 0;
  const { reduce } = useReducedMotionSafe();

  return (
    <section aria-labelledby="statement-h" className="flex flex-col gap-4">
      <h2 id="statement-h" className="sr-only">
        كشف الحساب
      </h2>
      <div className="grid gap-4 sm:grid-cols-3">
        <Stat label="إجمالي الطلبات" value={charged} />
        <Stat label="إجمالي المدفوع" value={paid} tone="success" />
        <Stat
          label={settled ? 'الرصيد' : 'الباقي عليك'}
          value={Math.abs(balance)}
          tone={settled ? 'success' : 'warning'}
          big
        />
      </div>
      <AnimatePresence mode="wait" initial={false}>
        {settled ? (
          <motion.div
            key="settled"
            role="status"
            initial={reduce ? false : { opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0 }}
            transition={{ type: 'spring', stiffness: 260, damping: 22 }}
            className="relative overflow-hidden rounded-[16px] border border-success/40 bg-success/10 p-5"
          >
            {!reduce ? <Sparkles /> : null}
            <p className="text-lg font-bold text-success">🎉 الحساب خالص</p>
            <p className="mt-1 text-sm text-ink-muted">
              {balance < 0
                ? `ليك رصيد ${formatEGP(-balance)} عند المصنع، هيتخصم من طلباتك الجاية.`
                : 'مفيش عليك أي مبالغ دلوقتي. شكراً ليك!'}
            </p>
          </motion.div>
        ) : (
          <motion.p
            key="owed"
            initial={reduce ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="text-sm text-ink-muted"
          >
            الأرقام دي بيسجلها المصنع. لو فيه حاجة مش مظبوطة، كلّمنا.
          </motion.p>
        )}
      </AnimatePresence>
    </section>
  );
}

function Stat({
  label,
  value,
  tone,
  big,
}: {
  label: string;
  value: number;
  tone?: 'success' | 'warning';
  big?: boolean;
}) {
  return (
    <div className={cn('glass rounded-[16px] p-5', big && 'sm:order-none')}>
      <p className="text-sm text-ink-muted">{label}</p>
      <p
        className={cn(
          'mt-2 font-extrabold',
          big ? 'text-3xl' : 'text-2xl',
          tone === 'success' && 'text-success',
          tone === 'warning' && 'text-warning',
        )}
      >
        <CountUp value={value} format={money} duration={0.8} />
      </p>
    </div>
  );
}

/** A few drifting dots for the "settled" card. Decorative only. */
function Sparkles() {
  return (
    <span aria-hidden className="pointer-events-none absolute inset-0">
      {[12, 30, 52, 70, 88].map((left, i) => (
        <motion.span
          key={left}
          className="absolute top-full size-1.5 rounded-full bg-success/70"
          style={{ left: `${left}%` }}
          animate={{ y: [0, -110], opacity: [0, 1, 0] }}
          transition={{
            duration: 2.4,
            delay: i * 0.35,
            repeat: Infinity,
            repeatDelay: 1.2,
            ease: 'easeOut',
          }}
        />
      ))}
    </span>
  );
}

// ── History ────────────────────────────────────────────────────────────────

function History({ uid }: { uid: string }) {
  const [max, setMax] = useState(LEDGER_PAGE_SIZE);
  const live = useLedger(uid, max);
  const { reduce } = useReducedMotionSafe();

  return (
    <section aria-labelledby="history-h" className="glass rounded-[16px] p-5">
      <h2 id="history-h" className="mb-4 text-lg font-bold">
        حركة الحساب
      </h2>
      {live.status === 'error' ? (
        <ErrorState message="مقدرناش نجيب حركة الحساب دلوقتي." onRetry={() => location.reload()} />
      ) : live.status === 'loading' ? (
        <div className="flex flex-col gap-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-14" />
          ))}
        </div>
      ) : live.data.entries.length === 0 ? (
        <p className="py-8 text-center text-ink-muted">لسه مفيش أي حركة على حسابك.</p>
      ) : (
        <>
          <ul className="divide-y divide-hairline">
            <AnimatePresence initial={false}>
              {live.data.entries.map((e) => (
                <motion.li
                  key={e.id}
                  initial={
                    reduce ? false : { opacity: 0, backgroundColor: 'rgba(59,130,246,0.18)' }
                  }
                  animate={{ opacity: 1, backgroundColor: 'rgba(59,130,246,0)' }}
                  transition={{ duration: 1.2 }}
                >
                  <EntryRow entry={e} />
                </motion.li>
              ))}
            </AnimatePresence>
          </ul>
          {live.data.hasMore ? (
            <div className="mt-4 flex justify-center">
              <Button variant="secondary" onClick={() => setMax((m) => m + LEDGER_PAGE_SIZE)}>
                عرض حركات أقدم
              </Button>
            </div>
          ) : null}
        </>
      )}
    </section>
  );
}

function EntryRow({ entry: e }: { entry: LedgerEntry }) {
  const credit = e.amountCents < 0;
  const detail = e.reason ?? e.note;
  return (
    <div className="flex items-start justify-between gap-4 py-3">
      <div className="min-w-0">
        <p className="font-medium">
          {LEDGER_LABEL[e.type]}
          {e.orderId ? (
            <Link
              href={`/orders/view?id=${encodeURIComponent(e.orderId)}`}
              className="ms-2 text-sm text-brand-blue-light hover:underline"
            >
              عرض الطلب
            </Link>
          ) : null}
        </p>
        <p className="text-xs text-ink-muted">{formatOrderDate(e.createdAt, true)}</p>
        {detail ? <p className="mt-1 text-sm text-ink-muted">{detail}</p> : null}
      </div>
      <div className="shrink-0 text-end">
        <p className={cn('tabular font-bold', credit ? 'text-success' : 'text-ink')}>
          {credit ? '−' : '+'}
          <bdi className="ms-1">{formatEGP(Math.abs(e.amountCents))}</bdi>
        </p>
        <p className="tabular text-xs text-ink-muted">
          الرصيد بعدها: {formatEGP(e.balanceAfterCents)}
        </p>
      </div>
    </div>
  );
}

// ── Profile ────────────────────────────────────────────────────────────────

function ProfileForm({
  uid,
  profile,
  email,
}: {
  uid: string;
  profile: CustomerProfile;
  email: string;
}) {
  const toast = useToast();
  const [name, setName] = useState(profile.name);
  const [phone, setPhone] = useState(profile.phone);
  const [errors, setErrors] = useState<{ name?: string; phone?: string }>({});
  const [saving, setSaving] = useState(false);
  const dirty = name.trim() !== profile.name || phone.trim() !== profile.phone;

  async function save(ev: FormEvent) {
    ev.preventDefault();
    const next: typeof errors = {};
    if (!text(2, 60).safeParse(name).success) next.name = 'اكتب اسمك (من 2 لـ 60 حرف).';
    if (!PhoneSchema.safeParse(phone.trim()).success)
      next.phone = 'رقم موبايل مصري من 11 رقم، يبدأ بـ 010 أو 011 أو 012 أو 015.';
    setErrors(next);
    if (Object.keys(next).length) return;
    setSaving(true);
    try {
      await updateDoc(doc(firebase().db, 'users', uid), { name: name.trim(), phone: phone.trim() });
      toast.show('اتحفظت بياناتك.', 'success');
    } catch (err) {
      toast.show(toAppError(err).message, 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      onSubmit={save}
      noValidate
      className="glass flex flex-col gap-4 rounded-[16px] p-5"
      aria-labelledby="profile-h"
    >
      <h2 id="profile-h" className="text-lg font-bold">
        بياناتك
      </h2>
      <Input
        label="الاسم"
        autoComplete="name"
        value={name}
        onChange={(e) => setName(e.target.value)}
        error={errors.name}
      />
      <Input
        label="الموبايل"
        type="tel"
        inputMode="numeric"
        autoComplete="tel"
        dir="ltr"
        value={phone}
        onChange={(e) => setPhone(e.target.value)}
        error={errors.phone}
      />
      <Input
        label="البريد الإلكتروني"
        value={email}
        dir="ltr"
        readOnly
        disabled
        hint="البريد مينفعش يتغير من هنا."
      />
      <Button type="submit" loading={saving} disabled={!dirty}>
        حفظ
      </Button>
    </form>
  );
}

// ── Sign out ───────────────────────────────────────────────────────────────

function SignOutCard() {
  const router = useRouter();
  const toast = useToast();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);

  async function everywhere() {
    setBusy(true);
    try {
      await signOutEverywhere();
      router.replace('/');
    } catch (err) {
      toast.show(toAppError(err).message, 'error');
      setBusy(false);
    }
  }

  return (
    <section className="glass flex flex-col gap-3 rounded-[16px] p-5" aria-labelledby="signout-h">
      <h2 id="signout-h" className="text-lg font-bold">
        تسجيل الخروج
      </h2>
      <Link
        href="/logout"
        className="inline-flex h-11 items-center justify-center rounded-sm border border-hairline hover:bg-white/5"
      >
        خروج من الجهاز ده
      </Link>
      {confirming ? (
        <div
          role="alert"
          className="flex flex-col gap-3 rounded-sm border border-danger/40 bg-danger/10 p-3"
        >
          <p className="text-sm">
            هيتم خروجك من كل الأجهزة اللي فاتح عليها حسابك، وهتحتاج تسجل دخول تاني على كل واحد.
          </p>
          <div className="flex gap-2">
            <Button variant="danger" loading={busy} onClick={everywhere} className="flex-1">
              أيوه، اخرج
            </Button>
            <Button variant="ghost" onClick={() => setConfirming(false)} disabled={busy}>
              لأ
            </Button>
          </div>
        </div>
      ) : (
        <Button variant="ghost" className="text-danger" onClick={() => setConfirming(true)}>
          خروج من كل الأجهزة
        </Button>
      )}
    </section>
  );
}

function AccountSkeleton() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true" aria-label="بيتم تحميل حسابك">
      <div className="grid gap-4 sm:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-24 rounded-[16px]" />
        ))}
      </div>
      <Skeleton className="h-64 rounded-[16px]" />
    </div>
  );
}
