import type { Metadata } from 'next';
import { Suspense } from 'react';

import { AuthFormSkeleton, AuthShell } from '@/components/auth/auth-shell';

import { LoginForm } from './login-form';

export const metadata: Metadata = { title: 'تسجيل الدخول', robots: { index: false } };

export default function LoginPage() {
  return (
    <AuthShell title="أهلاً بيك تاني" subtitle="ادخل على حسابك عشان تكمل طلبك وتتابع حسابك.">
      <Suspense fallback={<AuthFormSkeleton />}>
        <LoginForm />
      </Suspense>
    </AuthShell>
  );
}
