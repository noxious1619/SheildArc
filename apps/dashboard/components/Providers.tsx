'use client';
import { useRouter } from 'next/navigation';
import { useEffect, type ReactNode } from 'react';
import { setSignedOutHandler } from '@/lib/client';
import { tokenStore } from '@/lib/token';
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
  // Parent activity keeps the sign-in alive; 5 minutes without any locks it again (IDLE_MS in lib/token).
  useEffect(() => {
    let last = 0;
    const active = () => {
      const t = Date.now();
      if (t - last < 10_000) return; // at most one write every 10 s
      last = t;
      tokenStore.touch();
    };
    const events = ['pointerdown', 'keydown', 'wheel', 'touchstart'] as const;
    for (const e of events) window.addEventListener(e, active, { passive: true });
    return () => { for (const e of events) window.removeEventListener(e, active); };
  }, []);
  return <ShieldSocketProvider>{children}</ShieldSocketProvider>;
}
