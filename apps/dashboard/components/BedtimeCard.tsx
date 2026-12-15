'use client';
import type { PolicyConfig } from '@shieldarc/shared';
import { useState } from 'react';
import { api } from '@/lib/client';
import { setBedtimeTime, toggleBedtimeDay } from '@/lib/policyEdits';
import { tokenStore } from '@/lib/token';
import { versionRose, useConfirmed } from '@/lib/useConfirmed';
import { Card, InlineError, Pending, Switch, pillPrimary } from './ui';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** Bedtime lockout. Times are edited in a draft and saved together; the switch and the days send at once. */
export function BedtimeCard({ policy }: { policy: PolicyConfig }) {
  const action = useConfirmed(policy.version, versionRose);
  const b = policy.bedtime;
  const [draft, setDraft] = useState<{ start?: string; end?: string }>({});
  const start = draft.start ?? b.start;
  const end = draft.end ?? b.end;
  const dirty = start !== b.start || end !== b.end;
  const send = (next: PolicyConfig['bedtime']) => action.run(() => api.patchPolicy({ bedtime: next }, tokenStore.get()));

  return (
    <Card title="Bedtime Lockout" right={<span className="flex items-center gap-3"><Pending show={action.busy} /><Switch label="Bedtime Lockout" checked={b.enabled} busy={action.busy} onChange={(on) => void send({ ...b, enabled: on })} /></span>}>
      <div className="flex flex-wrap items-center gap-3">
        <label className="text-sm text-ink/60">From
          <input type="time" value={start} onChange={(e) => setDraft((d) => ({ ...d, start: e.target.value }))} className="ml-2 rounded-xl bg-canvas px-3 py-1.5 font-mono text-ink" />
        </label>
        <label className="text-sm text-ink/60">To
          <input type="time" value={end} onChange={(e) => setDraft((d) => ({ ...d, end: e.target.value }))} className="ml-2 rounded-xl bg-canvas px-3 py-1.5 font-mono text-ink" />
        </label>
        {dirty && (
          <button
            type="button" disabled={action.busy} className={pillPrimary}
            onClick={async () => { if (await send(setBedtimeTime(setBedtimeTime(b, 'start', start), 'end', end))) setDraft({}); }}
          >
            Save times
          </button>
        )}
      </div>
      <div role="group" aria-label="Bedtime days" className="mt-4 flex gap-2">
        {DAYS.map((d, i) => (
          <button
            key={d} type="button" aria-pressed={b.days.includes(i)} disabled={action.busy}
            onClick={() => void send(toggleBedtimeDay(b, i))}
            className={`h-10 w-12 rounded-full text-sm font-medium disabled:opacity-50 ${b.days.includes(i) ? 'bg-primary text-white' : 'bg-canvas text-ink/70'}`}
          >
            {d}
          </button>
        ))}
      </div>
      <InlineError message={action.error} />
    </Card>
  );
}
