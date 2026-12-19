'use client';
import type { SystemState } from '@shieldarc/shared';
import { dnrStatus } from '@/lib/sitesPage';
import { useNow } from './useNow';

const TONE = { ok: 'text-emerald-400', wait: 'text-amber-300', off: 'text-red-400' } as const;

/** What Chrome's declarativeNetRequest engine has applied, from the extension's heartbeat (measured by the backend). */
export function DnrEngineCard({ state, policyVersion }: { state: SystemState; policyVersion: number }) {
  const now = useNow(5000);
  const s = dnrStatus(state.sync, policyVersion, state.extensionOnline, now);
  return (
    <section className="rounded-3xl bg-ink p-6 text-white" aria-label="Chrome DNR Engine">
      <div className="flex items-center justify-between gap-3">
        <span className="rounded-full bg-primary/20 px-3 py-1 text-xs font-medium uppercase tracking-wider text-sky">Chrome DNR Engine</span>
        <span className={`text-sm ${TONE[s.tone]}`} data-testid="dnr-chip">{s.chip}</span>
      </div>
      <ul className="mt-4 flex flex-col gap-1.5 font-mono text-sm text-white/85">
        {s.lines.map((l) => <li key={l}><span className={`mr-2 ${s.tone === 'ok' ? 'text-emerald-400' : 'text-white/40'}`}>{s.tone === 'ok' ? '✓' : '·'}</span>{l}</li>)}
      </ul>
    </section>
  );
}
