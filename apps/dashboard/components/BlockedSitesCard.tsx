'use client';
import type { PolicyConfig } from '@shieldarc/shared';
import { useState } from 'react';
import { api } from '@/lib/client';
import { CATEGORY_LABELS, addSite, deleteSite, groupSites, isEntirelyBlocked, setEntireBlock, toggleSite } from '@/lib/policyEdits';
import { tokenStore } from '@/lib/token';
import { versionRose, useConfirmed } from '@/lib/useConfirmed';
import { blocklistBadge, oneTapSuggestions } from '@/lib/sitesPage';
import { Card, InlineError, Pending, Switch, pillDark, pillLight } from './ui';

/**
 * Blocked sites by category. Each edit rebuilds the list from the LIVE policy and changes only the named entry.
 * `full` (the Sites page) adds the count badge and the one-tap add chips.
 */
export function BlockedSitesCard({ policy, full = false }: { policy: PolicyConfig; full?: boolean }) {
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
  async function quickAdd(domain: string) {
    setFormError('');
    const r = addSite(policy.blockedDomains, domain);
    if (!r.added) return setFormError(r.error ?? 'Could not add that site.');
    await send(r.list);
  }

  return (
    <Card
      title={full ? 'Domain Blocklist' : 'Blocked Sites'}
      right={<span className="flex items-center gap-3"><Pending show={action.busy} />{full && <span className="rounded-full bg-sky/30 px-3 py-1 text-sm text-navy" data-testid="blocklist-badge">{blocklistBadge(policy, new Date())}</span>}</span>}
    >
      <div className="flex items-center justify-between gap-3 rounded-2xl bg-canvas/60 px-4 py-3">
        <p className="font-medium">Block Instagram Entirely</p>
        <Switch
          label="Block Instagram Entirely" busy={action.busy}
          checked={isEntirelyBlocked(policy.blockedDomains, 'instagram.com')}
          onChange={(on) => void send(setEntireBlock(policy.blockedDomains, 'instagram.com', on))}
        />
      </div>

      <div className="mt-3 flex items-center justify-between gap-3 rounded-2xl bg-canvas/60 px-4 py-3">
        <div>
          <p className="font-mono text-sm">youtube.com/shorts</p>
          <p className="text-sm text-ink/60">{policy.shortsHider ? 'Shorts hidden & redirected to the normal player' : 'Shorts allowed'}</p>
        </div>
        <Switch
          label="Hide YouTube Shorts" checked={policy.shortsHider} busy={action.busy}
          onChange={(on) => void action.run(() => api.patchPolicy({ shortsHider: on }, tokenStore.get()))}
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
      {full && oneTapSuggestions(policy.blockedDomains).length > 0 && (
        <div className="mt-4 flex flex-wrap items-center gap-2 text-sm text-ink/60">
          One-tap add:
          {oneTapSuggestions(policy.blockedDomains).map((d) => (
            <button key={d} type="button" disabled={action.busy} className={`${pillLight} font-mono`} onClick={() => void quickAdd(d)}>+ {d}</button>
          ))}
        </div>
      )}
      <InlineError message={formError || action.error} />
    </Card>
  );
}
