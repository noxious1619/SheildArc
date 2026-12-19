'use client';
import type { PermissionRequest } from '@shieldarc/shared';
import { api } from '@/lib/client';
import { timeAgo } from '@/lib/controlRoom';
import { tokenStore } from '@/lib/token';
import { useConfirmed } from '@/lib/useConfirmed';
import { InlineError, pill } from './ui';
import { useNow } from './useNow';

const REASONS: Record<PermissionRequest['reason'], string> = {
  homework: 'Homework', ten_mins: '10 more minutes', finish_message: 'Finish a message', arcade: 'Arcade reward',
};

function Row({ r, now, judge }: { r: PermissionRequest; now: number; judge: boolean }) {
  // Pending until the socket removes the request (the backend's `permissionDecision`).
  const action = useConfirmed(true, (_sent, still) => !still);
  const decide = (approved: boolean) => action.run(() => api.decidePermission(r.id, approved, approved ? 10 : 0, tokenStore.get()));
  return (
    <li className="rounded-2xl bg-white/10 p-4">
      <p className="text-lg font-semibold"><span className="font-mono">{r.domain}</span> · +10 min request</p>
      <p className="mt-1 text-sm text-white/70">
        <span className="mr-2 rounded-full bg-emerald-500/20 px-2 py-0.5 text-emerald-300">Live Request</span>
        {REASONS[r.reason]} · {timeAgo(r.at, now)}
      </p>
      {r.note && <p className="mt-1 text-sm text-white/70">“{r.note}”</p>}
      <div className="mt-3 flex justify-end gap-2">
        <button type="button" disabled={action.busy} onClick={() => void decide(false)} className={`${pill} bg-white/10 text-white`}>Deny</button>
        <button type="button" disabled={action.busy} onClick={() => void decide(true)} className={`${pill} bg-primary text-white`}>{action.busy ? 'Applying…' : judge ? 'Approve (+20 s · demo)' : 'Approve (+10 min)'}</button>
      </div>
      <InlineError message={action.error} />
    </li>
  );
}

export function RequestCard({ requests, judge = false }: { requests: PermissionRequest[]; judge?: boolean }) {
  const now = useNow(30_000);
  const pending = requests.filter((r) => r.status === 'pending');
  return (
    <section className="rounded-3xl bg-ink p-6 text-white" aria-label="Ask Permission requests">
      <h2 className="text-xl font-semibold tracking-tight">Ask Permission</h2>
      {pending.length === 0 ? (
        <p className="mt-3 text-white/70">No requests right now.</p>
      ) : (
        <ul className="mt-3 flex flex-col gap-3">{pending.map((r) => <Row key={r.id} r={r} now={now} judge={judge} />)}</ul>
      )}
    </section>
  );
}
