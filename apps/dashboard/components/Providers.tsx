'use client';
import { useRouter } from 'next/navigation';
import { useEffect, type ReactNode } from 'react';
import { setSignedOutHandler } from '@/lib/client';
import { ShieldSocketProvider } from '@/lib/ws';

export function Providers({ children }: { children: ReactNode }) {
  const router = useRouter();
  // Any 401 on a protected route: the token is already cleared, so go and sign in again, then come back here.
  useEffect(() => {
    setSignedOutHandler(() => {
      const here = window.location.pathname + window.location.search;
      router.push(window.location.pathname.startsWith('/unlock') ? '/unlock' : `/unlock?next=${encodeURIComponent(here)}`);
    });
  }, [router]);
  return <ShieldSocketProvider>{children}</ShieldSocketProvider>;
}
