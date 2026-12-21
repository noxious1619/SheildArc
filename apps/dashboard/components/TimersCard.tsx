'use client';
import { dateKey, type PolicyConfig } from '@shieldarc/shared';
import { useEffect, useState } from 'react';
import { api } from '@/lib/client';
import { DAY_SETS, describeDays, removeTimer, setTimer, type DaySet } from '@/lib/policyEdits';
import { timerRows } from '@/lib/sitesPage';
import { siteName } from '@/lib/unlock';
import { tokenStore } from '@/lib/token';
import { versionRose, useConfirmed } from '@/lib/useConfirmed';
import { Card, InlineError, Pending, pillDark, pillLight } from './ui';

/** Usage is not broadcast by the backend, so the card asks for it every 5 s (like the Control Room gauge). */
const POLL_MS = 5000;
const SEGMENTS = 15;

/**
 * Every timer that applies today, with usage from the extension and a +5m grant (it becomes a policy grant),
 * then every timer in the policy with a remove button, and a form to set one. Edits start from the LIVE list.
 */
export function TimersCard({ policy, judge }: { policy: PolicyConfig; judge: boolean }) {
  const action = useConfirmed(policy.version, versionRose);
  const [usage, setUsage] = useState<Array<{ domain: string; seconds: number }> | null>(null);
  const [now, setNow] = useState(() => new Date());
  const [site, setSite] = useState('');
  const [minutes, setMinutes] = useState('30');
  const [days, setDays] = useState<DaySet>('every');
  const [formError, setFormError] = useState('');
  const sendTimers = (timers: PolicyConfig['timers']) => action.run(() => api.patchPolicy({ timers }, tokenStore.get()));

  async function save() {
    setFormError('');
    const r = setTimer(policy.timers, site, Number(minutes), days);
    if (r.error) return setFormError(r.error);
    if (await sendTimers(r.timers)) setSite('');
  }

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
      <h3 className="mt-6 text-sm font-semibold text-ink/70">All timers</h3>
      {policy.timers.length === 0 && <p className="mt-2 text-sm text-ink/60">No timers set</p>}
      <ul className="mt-2 flex flex-col gap-1">
        {policy.timers.map((t, i) => (
          <li key={`${t.domain}-${i}`} className="flex items-center justify-between gap-3 rounded-xl px-2 py-1 text-sm">
            <span>
              <span className="font-mono">{t.domain}</span>
              <span className="text-ink/60"> · {t.dailyLimitMin} min · {describeDays(t.days)}</span>
            </span>
            <button
              type="button" disabled={action.busy} aria-label={`Remove the ${siteName(t.domain)} timer`}
              className="rounded-full px-2 text-ink/50 hover:bg-canvas hover:text-red-600 disabled:opacity-50"
              onClick={() => void sendTimers(removeTimer(policy.timers, t.domain))}
            >
              ×
            </button>
          </li>
        ))}
      </ul>
      <form className="mt-4 flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <input
          value={site} onChange={(e) => setSite(e.target.value)} aria-label="Site for the timer" placeholder="youtube.com"
          className="min-w-0 flex-1 rounded-full bg-canvas px-4 py-2 font-mono text-sm outline-none focus:ring-2 focus:ring-primary"
        />
        <input
          type="number" min={1} max={1440} step={1} value={minutes} onChange={(e) => setMinutes(e.target.value)} aria-label="Minutes per day"
          className="w-20 rounded-full bg-canvas px-3 py-2 font-mono text-sm outline-none focus:ring-2 focus:ring-primary"
        />
        <select
          value={days} onChange={(e) => setDays(e.target.value as DaySet)} aria-label="Which days"
          className="rounded-full bg-canvas px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-primary"
        >
          {(Object.keys(DAY_SETS) as DaySet[]).map((k) => <option key={k} value={k}>{describeDays(DAY_SETS[k])}</option>)}
        </select>
        <button type="submit" disabled={action.busy || !site.trim()} className={pillDark}>Set timer</button>
      </form>
      <p className="mt-2 text-xs text-ink/50">A timer for some days replaces that site&apos;s timer on those days only.</p>
      <InlineError message={formError || action.error} />
    </Card>
  );
}
