'use client';
import { useEffect, useState } from 'react';
import type { LedgerEntry, LedgerVerify } from '@/lib/api';
import { api } from '@/lib/client';
import { shortHash } from '@/lib/unlock';
import { useShieldSocket } from '@/lib/ws';

/** The last 3 ledger entries, newest first. Reloaded whenever a `policy` or `alert` message arrives. */
export function LockLedger() {
  const { policy, alerts } = useShieldSocket();
  const [entries, setEntries] = useState<LedgerEntry[] | null>(null);
  const [verify, setVerify] = useState<LedgerVerify | null>(null);
  const trigger = `${policy?.version ?? ''}|${alerts[0]?.id ?? ''}`;

  useEffect(() => {
    let cancelled = false;
    void Promise.all([api.getLedger(), api.verifyLedger()]).then(([l, v]) => {
      if (cancelled) return;
      if (l.ok) setEntries(l.data.slice(-3).reverse());
      if (v.ok) setVerify(v.data);
    });
    return () => { cancelled = true; };
  }, [trigger]);

  return (
    <section className="rounded-3xl bg-ink p-6 text-white" aria-label="Lock Ledger">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">Lock Ledger</h2>
        {verify && (
          <span className={`rounded-full px-3 py-1 text-xs font-medium ${verify.ok ? 'bg-primary/20 text-sky' : 'bg-red-500/20 text-red-200'}`}>
            {verify.ok ? `SHA-256 chain verified · ${verify.count} entries` : `Chain broken at #${verify.brokenAt}`}
          </span>
        )}
      </div>
      <ul className="mt-4 flex flex-col gap-2 font-mono text-xs text-white/70">
        {entries === null && <li>Loading…</li>}
        {entries?.length === 0 && <li>No entries yet.</li>}
        {entries?.map((e) => (
          <li key={e.seq} className="flex items-baseline gap-2">
            <span className="text-sky">#{shortHash(e.hash)}</span>
            <span className="truncate">{e.summary}</span>
            <span className="ml-auto shrink-0 text-white/40">{new Date(e.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
