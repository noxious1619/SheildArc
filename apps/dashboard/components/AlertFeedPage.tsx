'use client';
import type { Alert } from '@shieldarc/shared';
import { useEffect, useState } from 'react';
import type { LedgerVerify } from '@/lib/api';
import { statTiles } from '@/lib/alertFeed';
import { api } from '@/lib/client';
import { useShieldSocket } from '@/lib/ws';
import { AlertStream } from './AlertStream';
import { LedgerTable } from './LedgerTable';
import { PermissionQueue } from './PermissionQueue';
import { StatTiles } from './StatTiles';
import { useNow } from './useNow';
import { useSignedIn } from './useSignedIn';

/** Screen 7. Alerts come from the backend (up to 500) and are reloaded whenever the socket brings a new one. */
export function AlertFeedPage() {
  // The body reads the clock, so it renders only in the browser, after the PIN check (never during prerender).
  return useSignedIn('/alerts') ? <AlertFeed /> : null;
}

function AlertFeed() {
  const { alerts: live, requests, state, policy } = useShieldSocket();
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [verify, setVerify] = useState<LedgerVerify | null>(null);
  const now = useNow(60_000);
  const trigger = `${policy?.version ?? ''}|${live[0]?.id ?? ''}|${live.length}`;

  useEffect(() => {
    let cancelled = false;
    void Promise.all([api.listAlerts({ limit: 500 }), api.verifyLedger()]).then(([a, v]) => {
      if (cancelled) return;
      if (a.ok) setAlerts(a.data);
      if (v.ok) setVerify(v.data);
    });
    return () => { cancelled = true; };
  }, [trigger]);

  const pending = requests.filter((r) => r.status === 'pending').length;
  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-5">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight text-ink">Alert Feed & Tamper Audit</h1>
        <p className="text-ink/60">Alert Feed › Live Monitoring & Hash Ledger</p>
      </div>
      <StatTiles tiles={statTiles(alerts, pending, new Date(now))} verify={verify} />
      <div className="grid gap-5 xl:grid-cols-5">
        <div className="xl:col-span-3"><AlertStream alerts={alerts} /></div>
        <div className="flex flex-col gap-5 xl:col-span-2">
          <PermissionQueue requests={requests} judge={state?.judgeDemoMode ?? false} />
          <LedgerTable trigger={trigger} verify={verify} onVerified={setVerify} />
        </div>
      </div>
    </div>
  );
}
