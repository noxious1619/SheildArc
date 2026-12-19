'use client';
import type { LedgerVerify } from '@/lib/api';
import type { StatTiles as Tiles } from '@/lib/alertFeed';

const tile = 'rounded-3xl p-5';
const light = `${tile} bg-white`;

/** The four tiles of the design. Every number is counted from live data. */
export function StatTiles({ tiles, verify }: { tiles: Tiles; verify: LedgerVerify | null }) {
  return (
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
      <section className={light} aria-label="Threats Caught Today">
        <p className="text-sm text-ink/60">Threats Caught Today</p>
        <p className="mt-1 text-4xl font-semibold" data-testid="threats-today">{tiles.threatsToday}</p>
        <p className="mt-1 text-sm text-ink/60">Zero content uploaded · On-Device AI</p>
      </section>
      <section className={light} aria-label="Critical & High Alerts">
        <div className="flex items-start justify-between gap-2">
          <p className="text-sm text-ink/60">Critical & High Alerts</p>
          <span className="flex gap-1 text-xs font-semibold">
            <span className="rounded-full bg-red-100 px-2 py-0.5 text-red-800">{tiles.critical} Critical</span>
            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-amber-800">{tiles.high} High</span>
          </span>
        </div>
        <p className="mt-1 text-4xl font-semibold">{tiles.criticalHigh}</p>
        <p className="mt-1 text-sm text-ink/60">Immediate review items</p>
      </section>
      <section className={light} aria-label="Pending Requests">
        <div className="flex items-start justify-between gap-2">
          <p className="text-sm text-ink/60">Pending Requests</p>
          {tiles.pending > 0 && <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-800">Awaiting approval</span>}
        </div>
        <p className="mt-1 text-4xl font-semibold">{tiles.pending}</p>
        <p className="mt-1 text-sm text-ink/60">From the Chrome block page</p>
      </section>
      <section className={`${tile} bg-ink text-white`} aria-label="Tamper Chain Integrity">
        <p className="text-sm text-white/60">Tamper Chain Integrity</p>
        <p className={`mt-1 text-3xl font-semibold ${verify && !verify.ok ? 'text-red-300' : ''}`}>
          {!verify ? '…' : verify.ok ? '✓ Verified' : `✗ Broken at #${verify.brokenAt}`}
        </p>
        <p className="mt-1 text-sm text-white/60">{verify?.ok ? `${verify.count} SHA-256 blocks linked` : verify ? 'An entry was changed outside ShieldArc' : 'Checking the chain…'}</p>
      </section>
    </div>
  );
}
