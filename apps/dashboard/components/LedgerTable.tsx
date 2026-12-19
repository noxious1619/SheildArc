'use client';
import { useEffect, useState } from 'react';
import type { LedgerEntry, LedgerVerify } from '@/lib/api';
import { hashLink, ledgerKindLabel, verifyText } from '@/lib/alertFeed';
import { api } from '@/lib/client';
import { timeAgo } from '@/lib/controlRoom';
import { useNow } from './useNow';

/** The whole ledger, newest first. Verify Chain re-checks every hash on the backend; Export JSON downloads the chain. */
export function LedgerTable({ trigger, verify, onVerified }: { trigger: string; verify: LedgerVerify | null; onVerified: (v: LedgerVerify) => void }) {
  const now = useNow(30_000);
  const [entries, setEntries] = useState<LedgerEntry[] | null>(null);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    void api.getLedger().then((r) => { if (!cancelled && r.ok) setEntries([...r.data].reverse()); });
    return () => { cancelled = true; };
  }, [trigger]);

  async function check() {
    setChecking(true);
    setError('');
    const [r, l] = await Promise.all([api.verifyLedger(), api.getLedger()]);
    setChecking(false);
    if (l.ok) setEntries([...l.data].reverse()); // show the rows as they are now, edited ones included
    if (r.ok) onVerified(r.data);
    else setError(r.status === 0 ? 'Cannot reach the backend.' : r.error);
  }

  const broken = verify && !verify.ok ? verify.brokenAt : null;
  return (
    <section id="audit" className="rounded-3xl bg-ink p-6 text-white" aria-label="SHA-256 Tamper Audit Log">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-semibold tracking-tight">SHA-256 Tamper Audit Log</h2>
        <div className="flex gap-2">
          <button type="button" onClick={() => void check()} disabled={checking} className="rounded-full border border-sky/60 px-4 py-1.5 text-sm font-semibold text-sky disabled:opacity-50">
            {checking ? 'Checking…' : 'Verify Chain'}
          </button>
          <a href={api.exportLedgerUrl()} download className="rounded-full bg-white/10 px-4 py-1.5 text-sm font-semibold">Export JSON</a>
        </div>
      </header>
      <p className="mt-1 font-mono text-xs text-white/50">SQLite hash-chained ledger · tamper-evident</p>
      <p role="status" data-testid="verify-result" className={`mt-3 rounded-xl px-3 py-2 text-sm font-medium ${!verify ? 'bg-white/5 text-white/60' : verify.ok ? 'bg-emerald-500/15 text-emerald-200' : 'bg-red-500/20 text-red-200'}`}>
        {verifyText(verify)}
      </p>
      {error && <p role="alert" className="mt-2 text-sm text-red-200">{error}</p>}

      <ol className="mt-4 flex max-h-[34rem] flex-col gap-2 overflow-y-auto pr-1">
        {entries === null && <li className="text-white/60">Loading…</li>}
        {entries?.length === 0 && <li className="text-white/60">No entries yet.</li>}
        {entries?.map((e) => {
          const h = hashLink(e);
          const bad = broken !== null && e.seq >= broken;
          return (
            <li key={e.seq} data-seq={e.seq} className={`rounded-2xl px-4 py-3 ${e.seq === broken ? 'border border-red-400 bg-red-500/10' : 'bg-white/5'}`}>
              <div className="flex items-baseline justify-between gap-2">
                <span className="min-w-0 truncate font-medium">
                  <span className={bad ? 'text-red-300' : 'text-emerald-300'}>{bad ? '✗' : '✓'}</span> {e.summary}
                </span>
                <span className="shrink-0 text-xs text-white/50">{timeAgo(e.at, now)}</span>
              </div>
              <p className="mt-1 font-mono text-xs text-white/50">
                <span className="text-white/40">#{e.seq} · {ledgerKindLabel(e.kind)} · </span>
                <span className="text-sky">{h.hash}</span> ← {h.prev}
              </p>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
