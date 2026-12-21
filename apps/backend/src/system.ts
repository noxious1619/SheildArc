import { clonePreset, systemStateSchema, type SystemState } from '@shieldarc/shared';
import type { DatabaseSync } from 'node:sqlite';
import { tx } from './db';
import { getEgressCount } from './egress';
import { appendLedger } from './ledger';
import { getPolicy, writePolicy } from './policyStore';
import { getLastHeartbeat, getPolicyLocked, thresholdMs } from './tamper';

// Modes and the pause are persisted in `kv`: a backend restart in the middle of `unlock.ps1`'s
// pause must not raise a false tamper alert.
let store: DatabaseSync | null = null;
let devMode = false;
let judgeDemoMode = false;
let gracefulPauseUntil: number | null = null;
let aiEngineOnline = false;
let sync: SystemState['sync'];

/** Binds the database and loads the saved modes. Call once at startup, before anything else here. */
export function initSystem(db: DatabaseSync): void {
  store = db;
  const read = <T>(key: string, fallback: T): T => {
    const row = db.prepare('SELECT value FROM kv WHERE key = ?').get(key) as { value: string } | undefined;
    return row ? (JSON.parse(row.value) as T) : fallback;
  };
  devMode = read('devMode', false);
  judgeDemoMode = read('judgeDemoMode', false);
  gracefulPauseUntil = read<number | null>('gracefulPauseUntil', null);
  aiEngineOnline = false;
  sync = undefined;
}

function save(key: string, value: unknown): void {
  if (!store) throw new Error('system not initialised: call initSystem(db) first');
  store.prepare('INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
    .run(key, JSON.stringify(value));
}

/** 0 minutes cancels a pause. */
export function setGracefulPause(minutes: number, now: number = Date.now()): void {
  if (!Number.isFinite(minutes) || minutes < 0) throw new Error('pause minutes must be 0 or more');
  const until = minutes > 0 ? now + minutes * 60_000 : null;
  save('gracefulPauseUntil', until);
  gracefulPauseUntil = until;
}

/** Saves the mode and ledgers the change in one transaction. No change, no entry. */
function setMode(key: 'devMode' | 'judgeDemoMode', label: string, on: boolean): void {
  if (!store) throw new Error('system not initialised: call initSystem(db) first');
  const was = key === 'devMode' ? devMode : judgeDemoMode;
  tx(store, () => {
    save(key, on);
    if (was !== on) appendLedger(store!, { kind: 'system', summary: `${label} turned ${on ? 'on' : 'off'}`, data: { enabled: on } });
  });
  if (key === 'devMode') devMode = on; else judgeDemoMode = on;
}

/** Dev Mode switches tamper alerts off, so it is always on the ledger. */
export const setDevMode = (on: boolean): void => setMode('devMode', 'Dev Mode', on);
export const setJudgeDemo = (on: boolean): void => setMode('judgeDemoMode', 'Judge Demo Mode', on);

/** Set by the hub when the extension reports it applied a policy. Not persisted. */
export function setSync(s: SystemState['sync']): void {
  sync = s;
}

/** Set by the LLM client (Task 1.7). Not persisted: a restart has to prove it again. */
export function setAiEngineOnline(on: boolean): void {
  aiEngineOnline = on;
}

/** What the tamper monitor reads. */
export const getMonitorInput = () => ({ devMode, judgeDemoMode, gracefulPauseUntil });

export function getState(now: number = Date.now()): SystemState {
  const beat = getLastHeartbeat();
  return systemStateSchema.parse({
    judgeDemoMode,
    devMode,
    gracefulPauseUntil: gracefulPauseUntil !== null && gracefulPauseUntil > now ? new Date(gracefulPauseUntil).toISOString() : null,
    extensionOnline: beat !== null && now - beat <= thresholdMs(judgeDemoMode),
    aiEngineOnline,
    policyLocked: getPolicyLocked(),
    egressCount: getEgressCount(),
    ...(sync ? { sync } : {}),
  });
}

/**
 * Restores the seed state for the next demo run. Keeps the ledger, the PIN, signed-in tokens and the
 * modes, and keeps policy versions rising, so this deliberately does not call `seed()`.
 * The caller broadcasts `demoReset` and then the new policy (Task 1.6).
 */
export async function resetDemo(
  db: DatabaseSync,
  opts: { warmUp?: () => Promise<unknown>; now?: number } = {},
): Promise<{ ms: number }> {
  const start = performance.now();
  const updatedAt = new Date(opts.now ?? Date.now()).toISOString();
  tx(db, () => {
    const cur = getPolicy(db);
    writePolicy(db, { ...clonePreset('kid'), version: cur.version + 1, updatedAt });
    for (const t of ['alerts', 'usage', 'permissions', 'arcade_runs', 'arcade_profile', 'arcade_game_state']) db.exec(`DELETE FROM ${t}`);
    appendLedger(db, { kind: 'system', summary: 'Demo reset' });
  });
  try {
    await opts.warmUp?.();
  } catch (e) {
    console.warn('model warm-up failed after demo reset:', e); // the reset itself already happened
  }
  return { ms: Math.round(performance.now() - start) };
}
