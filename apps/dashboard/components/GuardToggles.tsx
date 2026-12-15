'use client';
import { GUARD_IDS, type PolicyConfig } from '@shieldarc/shared';
import { api } from '@/lib/client';
import { GUARD_SUBTITLES } from '@/lib/controlRoom';
import { guardPatch } from '@/lib/policyEdits';
import { tokenStore } from '@/lib/token';
import { versionRose, useConfirmed } from '@/lib/useConfirmed';
import { GUARD_LABELS } from '@/lib/unlock';
import { Card, InlineError, Pending, Switch } from './ui';

/** The six guards and Strict/Balanced. Every change is a PATCH; the switch moves only when the live policy says so. */
export function GuardToggles({ policy }: { policy: PolicyConfig }) {
  const action = useConfirmed(policy.version, versionRose);
  const sens = policy.sensitivity;
  return (
    <Card
      title="Live Protection Controls"
      right={
        <div className="flex items-center gap-3">
          <Pending show={action.busy} />
          <div role="group" aria-label="Image blur sensitivity" className="flex rounded-full bg-canvas p-1 text-sm font-semibold">
            {(['strict', 'balanced'] as const).map((s) => (
              <button
                key={s} type="button" aria-pressed={sens === s} disabled={action.busy}
                onClick={() => sens !== s && void action.run(() => api.patchPolicy({ sensitivity: s }, tokenStore.get()))}
                className={`rounded-full px-3 py-1 capitalize ${sens === s ? 'bg-white shadow' : 'text-ink/60'}`}
              >
                {s}
              </button>
            ))}
          </div>
        </div>
      }
    >
      <ul className="grid gap-3 sm:grid-cols-2">
        {GUARD_IDS.map((id) => (
          <li key={id} className="flex items-center justify-between gap-3 rounded-2xl bg-canvas/60 px-4 py-3">
            <div>
              <p className="font-medium">{GUARD_LABELS[id]}</p>
              <p className="text-sm text-ink/60">{GUARD_SUBTITLES[id]}</p>
            </div>
            <Switch
              label={GUARD_LABELS[id]} checked={policy.guards[id]} busy={action.busy}
              onChange={(on) => void action.run(() => api.patchPolicy(guardPatch(policy, id, on), tokenStore.get()))}
            />
          </li>
        ))}
      </ul>
      <InlineError message={action.error} />
    </Card>
  );
}
