'use client';
import type { PolicyConfig } from '@shieldarc/shared';
import { useState } from 'react';
import type { RuleBarProposal } from '@/lib/api';
import { api } from '@/lib/client';
import { AI_OFFLINE, RULE_BAR_PLACEHOLDER } from '@/lib/controlRoom';
import { tokenStore } from '@/lib/token';
import { versionRose, useConfirmed } from '@/lib/useConfirmed';
import { InlineError, pillLight, pillPrimary } from './ui';

/**
 * Plain-English rules. "Preview" asks the Local LLM for a proposal and shows it; nothing changes until the parent
 * presses Apply Live, which sends the returned patch through the normal PATCH route. Never applied automatically.
 */
export function RuleBar({ policy }: { policy: PolicyConfig }) {
  const [text, setText] = useState('');
  const [asking, setAsking] = useState(false);
  const [proposal, setProposal] = useState<{ p: RuleBarProposal; forVersion: number } | null>(null);
  const [error, setError] = useState('');
  const apply = useConfirmed(policy.version, versionRose);

  async function preview() {
    if (!text.trim()) return;
    setAsking(true);
    setError('');
    setProposal(null);
    const r = await api.ruleBar(text.trim(), tokenStore.get());
    setAsking(false);
    if (r.ok) setProposal({ p: r.data, forVersion: policy.version });
    else if (r.status === 503) setError(AI_OFFLINE);
    else if (r.status !== 401) setError(r.status === 0 ? 'Cannot reach the backend. Is it running?' : r.status === 504 ? 'The Local LLM took too long. Try again.' : r.error);
  }

  const p = proposal?.p;
  // The patch was built from the policy as it was at preview time: if that changed, it must be previewed again.
  const stale = proposal !== null && proposal.forVersion !== policy.version && !apply.busy;
  const empty = !p || Object.keys(p.patch).length === 0;

  return (
    <section className="rounded-3xl bg-white p-4" aria-label="Rule Bar">
      <form className="flex flex-wrap items-center gap-3" onSubmit={(e) => { e.preventDefault(); void preview(); }}>
        <input
          value={text} onChange={(e) => { setText(e.target.value); setProposal(null); }} aria-label="Type a rule"
          placeholder={RULE_BAR_PLACEHOLDER} maxLength={300}
          className="min-w-0 flex-1 bg-transparent px-2 py-2 outline-none placeholder:text-ink/40"
        />
        <button type="submit" disabled={asking || !text.trim()} className={pillLight}>{asking ? 'Thinking…' : 'Preview'}</button>
        <button
          type="button" className={pillPrimary} disabled={empty || stale || apply.busy}
          onClick={async () => { if (p && (await apply.run(() => api.patchPolicy(p.patch, tokenStore.get())))) { setProposal(null); setText(''); } }}
        >
          {apply.busy ? 'Applying…' : 'Apply Live'}
        </button>
      </form>

      {p && (
        <div className="mt-3 rounded-2xl bg-canvas/60 p-4">
          <p className="font-mono text-xs text-ink/60">Local LLM · {(p.ms / 1000).toFixed(1)} s</p>
          {p.summary.length > 0 && <ul className="mt-2 list-disc pl-5">{p.summary.map((s, i) => <li key={i}>{s}</li>)}</ul>}
          {p.summary.length === 0 && <p className="mt-2 text-ink/70">Nothing would change.</p>}
          {p.unsupported.length > 0 && (
            <div className="mt-2 text-sm text-ink/70"><p className="font-medium">Not supported:</p><ul className="list-disc pl-5">{p.unsupported.map((s, i) => <li key={i}>{s}</li>)}</ul></div>
          )}
          {p.warnings.length > 0 && (
            <ul className="mt-2 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900">{p.warnings.map((s, i) => <li key={i}>{s}</li>)}</ul>
          )}
          {stale && <p role="alert" className="mt-2 text-sm font-medium text-amber-800">The policy changed since this preview. Press Preview again.</p>}
        </div>
      )}
      <InlineError message={error || apply.error} />
    </section>
  );
}
