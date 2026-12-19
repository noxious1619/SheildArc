'use client';
import { useShieldSocket } from '@/lib/ws';
import { BedtimeCard } from './BedtimeCard';
import { BlockedSitesCard } from './BlockedSitesCard';
import { DnrEngineCard } from './DnrEngineCard';
import { SystemBar } from './SystemBar';
import { TimersCard } from './TimersCard';
import { useSignedIn } from './useSignedIn';

/** Screen "Blocked Sites, Bedtime & Timers": the Control Room's cards, full width, plus timers and the DNR engine. */
export function SitesPage() {
  // The body reads the clock, so it renders only in the browser, after the PIN check (never during prerender).
  return useSignedIn('/sites') ? <Sites /> : null;
}

function Sites() {
  const { policy, state } = useShieldSocket();
  if (!policy || !state) return <p className="text-ink/60">Waiting for the backend…</p>;
  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-5">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight text-ink">Blocked Sites &amp; Timers</h1>
        <p className="mb-4 text-ink/60">Sites &amp; Timers › Domains, Bedtime &amp; Daily Limits</p>
        <SystemBar state={state} policy={policy} />
      </div>
      <div className="grid gap-5 lg:grid-cols-5">
        <div className="lg:col-span-3"><BlockedSitesCard policy={policy} full /></div>
        <div className="flex flex-col gap-5 lg:col-span-2">
          <BedtimeCard policy={policy} />
          <TimersCard policy={policy} judge={state.judgeDemoMode} />
          <DnrEngineCard state={state} policyVersion={policy.version} />
        </div>
      </div>
    </div>
  );
}
