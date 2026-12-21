'use client';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { EnforcedCard } from '@/components/EnforcedCard';
import { LockLedger } from '@/components/LockLedger';
import { PinPad } from '@/components/PinPad';
import { PresetCards } from '@/components/PresetCards';
import { api } from '@/lib/client';
import { tokenStore } from '@/lib/token';
import { countdown, safeNext } from '@/lib/unlock';
import { useShieldSocket } from '@/lib/ws';

/** Locked: the PIN pad. Unlocked: the preset selector. The token lasts 15 minutes, then the pad comes back. */
export function UnlockScreen() {
  const router = useRouter();
  const params = useSearchParams();
  const { policy } = useShieldSocket();
  const [token, setToken] = useState<string | null | undefined>(undefined); // undefined: not read yet (server render)
  const [secondsLeft, setSecondsLeft] = useState(0);

  useEffect(() => { setToken(tokenStore.get()); }, []);

  // When the token expires, or 5 minutes pass without parent activity, go back to the PIN pad.
  useEffect(() => {
    if (!token) return;
    const tick = () => {
      const exp = tokenStore.expiresAt();
      const left = exp === null ? 0 : Math.ceil((exp - Date.now()) / 1000);
      setSecondsLeft(Math.max(0, left));
      if (left <= 0 || !tokenStore.get()) { tokenStore.clear(); setToken(null); }
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [token]);

  function unlocked(t: string, expiresAt: string) {
    tokenStore.set(t, expiresAt);
    setToken(t);
    const dest = safeNext(params.get('next')); // internal paths only
    if (params.get('next') !== null) router.replace(dest); // came here from a page that needed the PIN: go back to it
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[400px_1fr]">
      <section className="self-start rounded-3xl bg-white p-8" aria-label="Parent PIN">
        {token === undefined ? null : token ? (
          <div>
            <h1 className="text-3xl font-semibold tracking-tight text-ink">Control Room unlocked</h1>
            <p className="mt-2 text-ink/60">You can switch presets. The dashboard locks itself again in <span className="font-mono">{countdown(secondsLeft) ?? '0:00'}</span>.</p>
            <button
              type="button"
              onClick={() => { tokenStore.clear(); setToken(null); }}
              className="mt-6 rounded-full bg-ink px-6 py-3 font-semibold text-white"
            >
              Lock now
            </button>
          </div>
        ) : (
          <PinPad submit={(pin) => api.pinLogin(pin)} onUnlocked={unlocked} />
        )}
      </section>

      <div className="flex flex-col gap-6">
        <PresetCards token={token ?? null} policy={policy} />
        <div className="grid gap-4 md:grid-cols-2">
          <EnforcedCard policy={policy} />
          <LockLedger />
        </div>
      </div>
    </div>
  );
}
