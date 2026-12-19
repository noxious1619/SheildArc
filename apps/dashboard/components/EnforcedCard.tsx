'use client';
import type { PolicyConfig } from '@shieldarc/shared';
import { GUARD_LABELS, guardsOnCount, PRESET_INFO } from '@/lib/unlock';

const TOTAL = Object.keys(GUARD_LABELS).length;

/** What the backend says is enforced right now (from the live socket policy). */
export function EnforcedCard({ policy }: { policy: PolicyConfig | null }) {
  if (!policy) {
    return (
      <section className="rounded-3xl bg-white p-6">
        <p className="text-sm text-ink/60">Currently enforced</p>
        <p className="mt-2 text-lg font-semibold text-ink/60">Waiting for the backend…</p>
      </section>
    );
  }
  const on = guardsOnCount(policy.guards);
  const blocked = policy.blockedDomains.filter((b) => b.enabled).length;
  return (
    <section className="rounded-3xl bg-white p-6" aria-label="Currently enforced">
      <p className="text-sm text-ink/60">Currently enforced</p>
      <p className="mt-1 text-2xl font-semibold text-ink">{PRESET_INFO[policy.preset].name} active</p>
      <div className="mt-4 flex gap-1.5" aria-hidden="true">
        {Array.from({ length: TOTAL }, (_, i) => (
          <span key={i} className={`h-1.5 flex-1 rounded-full ${i < on ? 'bg-primary' : 'bg-canvas'}`} />
        ))}
      </div>
      <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
        <dt className="text-ink/60">Policy version</dt>
        <dd className="text-right font-mono">v{policy.version}</dd>
        <dt className="text-ink/60">Last updated</dt>
        <dd className="text-right">{new Date(policy.updatedAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}</dd>
        <dt className="text-ink/60">Guards on</dt>
        <dd className="text-right">{on} of {TOTAL}</dd>
        <dt className="text-ink/60">Blocked sites</dt>
        <dd className="text-right">{blocked}</dd>
      </dl>
    </section>
  );
}
