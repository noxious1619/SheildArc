'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { tokenStore } from '@/lib/token';

/** Parent screens need the PIN token. Without a valid one, go to /unlock?next=<this page>. Re-checked every 5 s (the 15-minute token). */
export function useSignedIn(next: string): boolean {
  const router = useRouter();
  const [signedIn, setSignedIn] = useState(false);
  useEffect(() => {
    const check = () => {
      if (tokenStore.get()) setSignedIn(true);
      else { setSignedIn(false); router.replace(`/unlock?next=${encodeURIComponent(next)}`); }
    };
    check();
    const id = setInterval(check, 5000);
    return () => clearInterval(id);
  }, [router, next]);
  return signedIn;
}
