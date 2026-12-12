import type { Metadata } from 'next';

import { AuthShell } from '@/components/auth/auth-shell';

import { ResetForm } from './reset-form';

export const metadata: Metadata = { title: 'تغيير كلمة المرور', robots: { index: false } };

export default function ResetPasswordPage() {
  return (
    <AuthShell title="نسيت كلمة المرور؟" subtitle="اكتب بريدك وهنبعتلك لينك تغيّر بيه كلمة المرور.">
      <ResetForm />
    </AuthShell>
  );
}
