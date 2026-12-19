'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { tokenStore } from '@/lib/token';
import { useShieldSocket } from '@/lib/ws';
import { BedtimeCard } from './BedtimeCard';
import { BlockedSitesCard } from './BlockedSitesCard';
import { GuardToggles } from './GuardToggles';
import { LockLedger } from './LockLedger';
import { MiniAlertFeed } from './MiniAlertFeed';
import { PrivacyCard } from './PrivacyCard';
import { RequestCard } from './RequestCard';
import { RuleBar } from './RuleBar';
import { ScreenTimeGauge } from './ScreenTimeGauge';
import { SystemBar } from './SystemBar';

/** The main parent screen. It needs the PIN token: without a valid one it goes to /unlock?next=/. */
export function ControlRoom() {
  const router = useRouter();
  const { policy, state, alerts, requests } = useShieldSocket();
  const [signedIn, setSignedIn] = useState(false);

  useEffect(() => {
    const check = () => {
      if (tokenStore.get()) setSignedIn(true);
      else { setSignedIn(false); router.replace('/unlock?next=/'); }
    };
    check();
    const id = setInterval(check, 5000); // a 15-minute token that ran out
    return () => clearInterval(id);
  }, [router]);

  if (!signedIn) return null;
  if (!policy || !state) return <p className="text-ink/60">Waiting for the backend…</p>;

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-5">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight text-ink">Safety Overview</h1>
        <p className="mb-4 text-ink/60">Control Room › Live Guardrails</p>
        <SystemBar state={state} policy={policy} />
      </div>
      <RuleBar policy={policy} />
      <div className="grid gap-5 lg:grid-cols-3">
        <div className="flex flex-col gap-5 lg:col-span-2">
          <GuardToggles policy={policy} />
          <BlockedSitesCard policy={policy} />
          <BedtimeCard policy={policy} />
        </div>
        <div className="flex flex-col gap-5">
          <RequestCard requests={requests} judge={state.judgeDemoMode} />
          <PrivacyCard state={state} />
          <ScreenTimeGauge policy={policy} judge={state.judgeDemoMode} />
        </div>
      </div>
      <div className="grid gap-5 lg:grid-cols-3">
        <div className="lg:col-span-2"><MiniAlertFeed alerts={alerts} /></div>
        <LockLedger />
      </div>
    </div>
  );
}
