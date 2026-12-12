'use client';

import { signOut } from 'firebase/auth';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

import { firebase } from '@/lib/firebase';

/** Signs out on this device and returns home. ("Sign out everywhere" lives on /account.) */
export default function LogoutPage() {
  const router = useRouter();
  useEffect(() => {
    let cancelled = false;
    void signOut(firebase().auth).finally(() => {
      if (!cancelled) router.replace('/');
    });
    return () => {
      cancelled = true;
    };
  }, [router]);

  return (
    <div className="grid min-h-[50dvh] place-items-center text-ink-muted" role="status">
      بيتم تسجيل الخروج…
    </div>
  );
}
