'use client';
import type { PolicyConfig } from '@shieldarc/shared';
import { useState } from 'react';
import { api } from '@/lib/client';
import { CATEGORY_LABELS, addSite, deleteSite, groupSites, isEntirelyBlocked, setEntireBlock, toggleSite } from '@/lib/policyEdits';
import { tokenStore } from '@/lib/token';
import { versionRose, useConfirmed } from '@/lib/useConfirmed';
import { Card, InlineError, Pending, Switch, pillDark } from './ui';

/** Blocked sites by category. Each edit rebuilds the list from the LIVE policy and changes only the named entry. */
export function BlockedSitesCard({ policy }: { policy: PolicyConfig }) {
  const action = useConfirmed(policy.version, versionRose);
  const [input, setInput] = useState('');
  const [formError, setFormError] = useState('');
  const send = (list: PolicyConfig['blockedDomains']) => action.run(() => api.patchPolicy({ blockedDomains: list }, tokenStore.get()));
  const groups = groupSites(policy.blockedDomains);

  async function add() {
    setFormError('');
    const r = addSite(policy.blockedDomains, input);
    if (!r.added) return setFormError(r.error ?? 'Could not add that site.');
    if (await send(r.list)) setInput('');
  }

  return (
    <Card title="Blocked Sites" right={<Pending show={action.busy} />}>
      <div className="flex items-center justify-between gap-3 rounded-2xl bg-canvas/60 px-4 py-3">
        <p className="font-medium">Block Instagram Entirely</p>
        <Switch
          label="Block Instagram Entirely" busy={action.busy}
          checked={isEntirelyBlocked(policy.blockedDomains, 'instagram.com')}
          onChange={(on) => void send(setEntireBlock(policy.blockedDomains, 'instagram.com', on))}
        />
      </div>

      {groups.length === 0 && <p className="mt-4 text-sm text-ink/60">No sites are blocked.</p>}
      {groups.map((g) => (
        <div key={g.category} className="mt-4">
          <h3 className="text-xs font-medium uppercase tracking-wider text-ink/50">{CATEGORY_LABELS[g.category]}</h3>
          <ul className="mt-2 flex flex-col gap-2">
            {g.sites.map((s) => (
              <li key={s.domain} className="flex items-center justify-between gap-3 rounded-2xl bg-canvas/60 px-4 py-2">
                <span className="font-mono text-sm">
                  {s.domain}
                  {s.schedule && <span className="ml-2 text-ink/60">{s.schedule.start}–{s.schedule.end}</span>}
                </span>
                <span className="flex items-center gap-3">
                  <Switch label={`Block ${s.domain}`} checked={s.enabled} busy={action.busy} onChange={(on) => void send(toggleSite(policy.blockedDomains, s.domain, on))} />
                  <button
                    type="button" aria-label={`Delete ${s.domain}`} disabled={action.busy}
                    onClick={() => void send(deleteSite(policy.blockedDomains, s.domain))}
                    className="h-8 w-8 rounded-full text-lg leading-none text-ink/60 hover:bg-white disabled:opacity-50"
                  >
                    ×
                  </button>
                </span>
              </li>
            ))}
          </ul>
        </div>
      ))}

      <form className="mt-5 flex gap-2" onSubmit={(e) => { e.preventDefault(); void add(); }}>
        <input
          value={input} onChange={(e) => setInput(e.target.value)} aria-label="Site to block" placeholder="example.com"
          className="min-w-0 flex-1 rounded-full bg-canvas px-4 py-2 font-mono text-sm outline-none focus:ring-2 focus:ring-primary"
        />
        <button type="submit" disabled={action.busy || !input.trim()} className={pillDark}>+ Add site</button>
      </form>
      <InlineError message={formError || action.error} />
    </Card>
  );
}
