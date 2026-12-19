'use client';
import type { PolicyConfig, SystemState } from '@shieldarc/shared';
import { useState } from 'react';
import { api } from '@/lib/client';
import { AI_OFFLINE, AI_READY, DEV_MODE_CONFIRM, RESET_CONFIRM, syncChipText } from '@/lib/controlRoom';
import { tokenStore } from '@/lib/token';
import { useConfirmed } from '@/lib/useConfirmed';
import { PRESET_INFO } from '@/lib/unlock';
import { InlineError, Switch, pill } from './ui';

const chip = 'inline-flex items-center gap-2 rounded-full bg-white px-4 py-2 text-sm font-medium';
const Dot = ({ ok }: { ok: boolean }) => <span className={`h-2 w-2 rounded-full ${ok ? 'bg-emerald-500' : 'bg-amber-500'}`} />;

/** Mode toggles, Reset Demo and the live status chips. Everything shown comes from the socket's `system` state. */
export function SystemBar({ state, policy }: { state: SystemState; policy: PolicyConfig }) {
  const judge = useConfirmed(state.judgeDemoMode, (s, n) => n !== s);
  const dev = useConfirmed(state.devMode, (s, n) => n !== s);
  const [confirm, setConfirm] = useState<'dev' | 'reset' | null>(null);
  const [resetMs, setResetMs] = useState<number | null>(null);
  const [resetting, setResetting] = useState(false);
  const [resetError, setResetError] = useState('');

  async function reset() {
    setConfirm(null);
    setResetting(true);
    setResetError('');
    const r = await api.resetDemo(tokenStore.get());
    setResetting(false);
    if (r.ok) setResetMs(r.data.ms);
    else if (r.status !== 401) setResetError(r.status === 0 ? 'Cannot reach the backend. Is it running?' : r.error);
  }

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        <span className={chip}>{PRESET_INFO[policy.preset].name}</span>
        <span className={chip}><Dot ok={state.extensionOnline} />{state.extensionOnline ? 'Extension online' : 'Extension offline'}</span>
        <span className={chip}><Dot ok={state.aiEngineOnline} />{state.aiEngineOnline ? AI_READY : AI_OFFLINE}</span>
        <span className={chip}><Dot ok={state.policyLocked} />{state.policyLocked ? 'Policy locked' : 'Policy unlocked'}</span>
        <span className={`${chip} font-mono`}>{syncChipText(state.sync, policy.version)}</span>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-4">
        <label className={`${chip} cursor-pointer`}>
          Judge Demo Mode
          <Switch label="Judge Demo Mode" checked={state.judgeDemoMode} busy={judge.busy} onChange={(on) => void judge.run(() => api.setJudgeDemo(on, tokenStore.get()))} />
        </label>
        <label className={`${chip} cursor-pointer`}>
          Dev Mode
          <Switch
            label="Dev Mode" checked={state.devMode} busy={dev.busy}
            onChange={(on) => (on ? setConfirm('dev') : void dev.run(() => api.setDevMode(false, tokenStore.get())))}
          />
        </label>
        <button type="button" disabled={resetting} onClick={() => setConfirm('reset')} className={`${pill} bg-white text-ink`}>
          {resetting ? 'Resetting…' : 'Reset Demo'}
        </button>
        {resetMs !== null && <span role="status" className="font-mono text-sm text-ink/70">Reset in {resetMs} ms</span>}
      </div>

      {confirm && (
        <div role="alertdialog" aria-label="Confirm" className="mt-3 flex flex-wrap items-center gap-3 rounded-2xl bg-white px-4 py-3">
          <p className="font-medium">{confirm === 'dev' ? DEV_MODE_CONFIRM : RESET_CONFIRM}</p>
          <button
            type="button" className={`${pill} bg-ink text-white`}
            onClick={() => { const c = confirm; setConfirm(null); if (c === 'dev') void dev.run(() => api.setDevMode(true, tokenStore.get())); else void reset(); }}
          >
            {confirm === 'dev' ? 'Turn on Dev Mode' : 'Reset'}
          </button>
          <button type="button" className={`${pill} bg-canvas`} onClick={() => setConfirm(null)}>Cancel</button>
        </div>
      )}
      <InlineError message={judge.error || dev.error || resetError} />
    </div>
  );
}
