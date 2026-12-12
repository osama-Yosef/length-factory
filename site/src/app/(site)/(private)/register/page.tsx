import type { Metadata } from 'next';
import { Suspense } from 'react';

import { AuthFormSkeleton, AuthShell } from '@/components/auth/auth-shell';

import { RegisterForm } from './register-form';

export const metadata: Metadata = { title: 'حساب جديد', robots: { index: false } };

export default function RegisterPage() {
  return (
    <AuthShell title="اعمل حسابك" subtitle="حساب واحد تطلب بيه وتتابع طلباتك وكشف حسابك.">
      <Suspense fallback={<AuthFormSkeleton />}>
        <RegisterForm />
      </Suspense>
    </AuthShell>
  );
}
