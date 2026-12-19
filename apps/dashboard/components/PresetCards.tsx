'use client';
import { PRESETS, type PolicyConfig, type PresetId } from '@shieldarc/shared';
import { useEffect, useState } from 'react';
import { api } from '@/lib/client';
import { PRESET_INFO, presetSummary } from '@/lib/unlock';

const IDS: PresetId[] = ['kid', 'teen', 'focus', 'senior'];
const WAIT_FOR_SOCKET_MS = 6000;

/**
 * The four presets, built from the shared `PRESETS`. The highlight and "Selected" follow the live policy from the
 * socket, never what was just clicked: after a click the card says "Applying…" until the backend's own `policy`
 * message says so.
 */
export function PresetCards({ token, policy }: { token: string | null; policy: PolicyConfig | null }) {
  const [applying, setApplying] = useState<PresetId | null>(null);
  const [error, setError] = useState('');
  const live = policy?.preset ?? null;

  useEffect(() => { if (applying && live === applying) setApplying(null); }, [applying, live]);
  useEffect(() => {
    if (!applying) return;
    const id = setTimeout(() => {
      setApplying(null);
      setError('The backend accepted the change but the live update has not arrived. Check the connection.');
    }, WAIT_FOR_SOCKET_MS);
    return () => clearTimeout(id);
  }, [applying]);

  async function choose(id: PresetId) {
    setError('');
    setApplying(id);
    const r = await api.applyPreset(id, token);
    if (!r.ok) {
      setApplying(null); // keep the old selection
      setError(r.status === 0 ? 'Cannot reach the backend. Is it running?' : r.error);
    }
  }

  return (
    <section aria-labelledby="presets-h">
      <h2 id="presets-h" className="text-2xl font-semibold tracking-tight text-ink">Select Starting Preset</h2>
      <p className="mt-1 text-ink/60">
        {token ? 'Applied through the backend and shown here once it confirms.' : 'Unlock with the Parent PIN to switch presets.'}
      </p>
      {error && <p role="alert" className="mt-3 rounded-xl bg-red-50 px-4 py-2 text-sm text-red-800">{error}</p>}

      <ul className="mt-4 flex flex-col gap-4">
        {IDS.map((id) => {
          const selected = live === id;
          const busy = applying === id;
          return (
            <li key={id} className={`rounded-3xl border-2 bg-white p-6 ${selected ? 'border-primary bg-primary/5' : 'border-transparent'}`}>
              <div className="flex items-center justify-between gap-4">
                <h3 className="text-xl font-semibold text-ink">{PRESET_INFO[id].name}</h3>
                {selected ? (
                  <span className="rounded-full bg-primary px-4 py-1.5 text-sm font-semibold text-white">Selected ✓</span>
                ) : (
                  <button
                    type="button"
                    onClick={() => void choose(id)}
                    disabled={!token || applying !== null}
                    title={token ? undefined : 'Unlock with the Parent PIN first'}
                    className="rounded-full bg-canvas px-4 py-1.5 text-sm font-semibold text-ink hover:bg-sky/40 disabled:opacity-50 disabled:hover:bg-canvas"
                  >
                    {busy ? 'Applying…' : 'Select'}
                  </button>
                )}
              </div>
              <p className="mt-1 text-ink/60">{PRESET_INFO[id].blurb}</p>
              <ul className="mt-3 flex flex-wrap gap-2">
                {presetSummary(PRESETS[id]).map((chip) => (
                  <li key={chip} className="rounded-full bg-canvas px-3 py-1 text-sm text-ink/80">{chip}</li>
                ))}
              </ul>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
