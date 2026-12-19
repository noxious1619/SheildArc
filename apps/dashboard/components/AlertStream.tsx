'use client';
import type { Alert, AlertSource, Severity } from '@shieldarc/shared';
import { useState } from 'react';
import { SEVERITIES, SEVERITY_LABELS, SOURCE_LABELS, filterAlerts } from '@/lib/alertFeed';
import { timeAgo } from '@/lib/controlRoom';
import { useNow } from './useNow';

const BADGE: Record<Severity, string> = {
  critical: 'bg-red-100 text-red-800', high: 'bg-amber-100 text-amber-800', medium: 'bg-sky/40 text-navy', info: 'bg-canvas text-ink/70',
};
const EDGE: Record<Severity, string> = { critical: 'border-l-red-500', high: 'border-l-amber-400', medium: 'border-l-transparent', info: 'border-l-transparent' };
const chip = (on: boolean) => `rounded-full px-3 py-1.5 text-sm font-medium ${on ? 'bg-ink text-white' : 'bg-canvas text-ink/70 hover:bg-canvas/70'}`;

/** Searchable, filterable stream. Filters run on the loaded alerts, so typing never waits on the backend. */
export function AlertStream({ alerts }: { alerts: Alert[] }) {
  const now = useNow(30_000);
  const [severity, setSeverity] = useState<Severity | undefined>();
  const [source, setSource] = useState<AlertSource | undefined>();
  const [q, setQ] = useState('');
  const shown = filterAlerts(alerts, { severity, source, q });

  return (
    <section className="rounded-3xl bg-white p-6" aria-label="Real-Time Alert Stream">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-semibold tracking-tight">Real-Time Alert Stream</h2>
        <input
          type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search alerts…" aria-label="Search alerts"
          className="w-56 rounded-full bg-canvas px-4 py-2 text-sm outline-none focus:ring-2 focus:ring-primary"
        />
      </header>
      <div className="mt-3 flex flex-wrap items-center gap-2" role="group" aria-label="Severity filter">
        <button type="button" aria-pressed={!severity} className={chip(!severity)} onClick={() => setSeverity(undefined)}>All</button>
        {SEVERITIES.map((s) => (
          <button key={s} type="button" aria-pressed={severity === s} className={chip(severity === s)} onClick={() => setSeverity(severity === s ? undefined : s)}>
            {SEVERITY_LABELS[s]}
          </button>
        ))}
        <select
          aria-label="Source filter" value={source ?? ''} onChange={(e) => setSource((e.target.value || undefined) as AlertSource | undefined)}
          className="ml-auto rounded-full bg-canvas px-3 py-1.5 text-sm"
        >
          <option value="">All sources</option>
          {(Object.keys(SOURCE_LABELS) as AlertSource[]).map((s) => <option key={s} value={s}>{SOURCE_LABELS[s]}</option>)}
        </select>
      </div>

      <ul className="mt-4 flex flex-col gap-2" aria-label="Alerts">
        {shown.length === 0 && <li className="rounded-2xl bg-canvas/60 px-4 py-6 text-center text-ink/60">{alerts.length ? 'No alerts match these filters.' : 'No alerts yet.'}</li>}
        {shown.map((a) => (
          <li key={a.id} data-severity={a.severity} className={`flex items-center gap-3 rounded-2xl border-l-4 bg-canvas/60 px-4 py-3 ${EDGE[a.severity]}`}>
            <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold ${BADGE[a.severity]}`}>{SEVERITY_LABELS[a.severity]}</span>
            <span className="min-w-0 flex-1">
              <span className="block truncate font-semibold">{a.title}</span>
              <span className="block truncate text-sm text-ink/60">{a.detail}{a.site && <span className="ml-1 font-mono">· {a.site}</span>}</span>
            </span>
            <span className="hidden shrink-0 rounded-full bg-white px-3 py-1 text-xs font-medium text-ink/70 sm:inline">{SOURCE_LABELS[a.source]}</span>
            <span className="w-16 shrink-0 text-right text-sm text-ink/60">{timeAgo(a.at, now)}</span>
          </li>
        ))}
      </ul>
      <p className="mt-4 flex items-center gap-2 border-t border-canvas pt-3 text-sm text-ink/60">
        <span className="h-2 w-2 rounded-full bg-emerald-500" />Listening to the local backend · no external calls
      </p>
    </section>
  );
}
