'use client';
import { dateKey, type PolicyConfig } from '@shieldarc/shared';
import { useEffect, useState } from 'react';
import { api } from '@/lib/client';
import { timerRows } from '@/lib/sitesPage';
import { tokenStore } from '@/lib/token';
import { versionRose, useConfirmed } from '@/lib/useConfirmed';
import { Card, InlineError, Pending, pillLight } from './ui';

/** Usage is not broadcast by the backend, so the card asks for it every 5 s (like the Control Room gauge). */
const POLL_MS = 5000;
const SEGMENTS = 15;

/** Every timer that applies today, with usage from the extension and a +5m grant (it becomes a policy grant). */
export function TimersCard({ policy, judge }: { policy: PolicyConfig; judge: boolean }) {
  const action = useConfirmed(policy.version, versionRose);
  const [usage, setUsage] = useState<Array<{ domain: string; seconds: number }> | null>(null);
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    let stop = false;
    const load = async () => {
      const d = new Date();
      const r = await api.getUsage(dateKey(d));
      if (!stop && r.ok) { setUsage(r.data); setNow(d); }
    };
    void load();
    const id = setInterval(load, POLL_MS);
    return () => { stop = true; clearInterval(id); };
  }, []);

  const rows = usage === null ? null : timerRows(policy, usage, now, judge);
  const granted = rows?.filter((r) => r.grantedMin > 0) ?? [];

  return (
    <Card title="App & Site Timers" right={<Pending show={action.busy} />}>
      {rows === null && <p className="text-sm text-ink/60">Waiting for usage…</p>}
      {rows?.length === 0 && <p className="text-sm text-ink/60">No timers apply today</p>}
      <ul className="flex flex-col gap-3">
        {rows?.map((r) => {
          const usedSegs = r.limitSec > 0 ? Math.round(((r.limitSec - r.leftSec) / r.limitSec) * SEGMENTS) : SEGMENTS;
          return (
            <li key={r.domain} className="rounded-2xl bg-canvas/60 px-4 py-3" aria-label={`${r.name} timer`}>
              <div className="flex items-baseline justify-between gap-3">
                <p className="font-medium">{r.name}</p>
                <p className={`text-sm ${r.leftSec === 0 ? 'text-red-600' : 'text-primary'}`}>
                  <span data-testid={`left-${r.domain}`}>{r.left}</span> / {r.of} left
                </p>
              </div>
              <div className="mt-2 flex gap-1" aria-hidden="true">
                {Array.from({ length: SEGMENTS }, (_, i) => (
                  <span key={i} className={`h-2 flex-1 rounded-full ${i < usedSegs ? 'bg-navy' : 'bg-sky'}`} />
                ))}
              </div>
              <div className="mt-3 flex items-center gap-2">
                <button
                  type="button" disabled={action.busy} className={pillLight} aria-label={`Add 5 minutes to ${r.name}`}
                  onClick={() => void action.run(() => api.grantTime(r.domain, 5, tokenStore.get()))}
                >
                  +5m
                </button>
                {r.grantedMin > 0 && <span className="text-xs text-ink/60">+{r.grantedMin} min granted today{judge ? ' · demo' : ''}</span>}
              </div>
            </li>
          );
        })}
      </ul>
      {granted.length > 0 && (
        <p className="mt-4 rounded-2xl bg-sky/30 px-4 py-3 text-sm text-navy">
          Extra time today: {granted.map((r) => `+${r.grantedMin} min ${r.name}`).join(', ')}
        </p>
      )}
      <InlineError message={action.error} />
    </Card>
  );
}
