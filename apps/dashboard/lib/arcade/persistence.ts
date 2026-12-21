import {
  applyTrustTrapResult, arcadeSnapshotSchema, emptyArcadeSnapshot, scoreChatRun, trustTrapResultSchema,
  type ArcadeSnapshot, type TrustTrapPostResponse, type TrustTrapResult, type TrustTrapRunReport,
} from '@shieldarc/shared';
import { z } from 'zod';
import type { Result } from '../api';

// localStorage mirror of the arcade snapshot, the offline result queue, and the child's settings (spec 03 §6.5, §9).
// No React and no clock here: `nowIso` is passed in, storage and the API are injected.

export interface KV { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void }
export const MIRROR_KEY = 'shieldarc.arcade.v1';
export const SETTINGS_KEY = 'shieldarc.arcade.settings.v1';
export interface Mirror { snapshot: ArcadeSnapshot; queue: TrustTrapResult[] }
export interface ArcadeSettings { muted: boolean; seenHowTo: boolean; difficultyView: 'easy' | 'hard' }
export const DEFAULT_SETTINGS: ArcadeSettings = { muted: false, seenHowTo: false, difficultyView: 'easy' };

const mirrorSchema = z.object({ snapshot: arcadeSnapshotSchema, queue: z.array(trustTrapResultSchema) });
const settingsSchema = z.object({
  muted: z.boolean().catch(false), seenHowTo: z.boolean().catch(false), difficultyView: z.enum(['easy', 'hard']).catch('easy'),
});

function readJson(kv: KV, key: string): unknown {
  try {
    const raw = kv.getItem(key);
    return raw === null ? undefined : JSON.parse(raw);
  } catch {
    return undefined;
  }
}
function writeJson(kv: KV, key: string, value: unknown): void {
  try { kv.setItem(key, JSON.stringify(value)); } catch { /* storage full or blocked: the backend still has it */ }
}

/** Zod-validated; corrupt or missing → an empty snapshot and an empty queue. */
export function loadMirror(kv: KV, nowIso: string): Mirror {
  const parsed = mirrorSchema.safeParse(readJson(kv, MIRROR_KEY));
  return parsed.success ? parsed.data : { snapshot: emptyArcadeSnapshot(nowIso), queue: [] };
}
export function saveMirror(kv: KV, m: Mirror): void {
  writeJson(kv, MIRROR_KEY, m);
}
export function loadSettings(kv: KV): ArcadeSettings {
  const raw = readJson(kv, SETTINGS_KEY);
  const parsed = settingsSchema.safeParse(raw ?? {});
  return parsed.success ? parsed.data : { ...DEFAULT_SETTINGS };
}
export function saveSettings(kv: KV, s: ArcadeSettings): void {
  writeJson(kv, SETTINGS_KEY, s);
}

export interface ArcadeApi {
  getArcadeSnapshot(): Promise<Result<ArcadeSnapshot>>;
  postTrustTrapResult(r: TrustTrapResult): Promise<Result<TrustTrapPostResponse>>;
}

/** A report for a result the local reducer refused (a locked chat): no coins, no badges. */
function fallbackReport(r: TrustTrapResult, streak: number): TrustTrapRunReport {
  const run = scoreChatRun(r.chatId, r.attempts);
  return { chatId: r.chatId, ...run, coinsEarned: 0, newBadges: [], bonusCoins: 0, trustStreak: streak, firstCompletion: false };
}

/**
 * Apply locally (for the instant report), then POST. ok → server snapshot + server report, synced.
 * status 0 (offline or timed out) → queue it, local snapshot + local report, not synced, saved. Other 4xx/5xx → do not
 * queue, keep the mirror unchanged, return a zero-coin no-badge report with saved false, console.warn.
 * Earlier queued results are flushed first so the server sees them in order.
 */
export async function submitResult(api: ArcadeApi, m: Mirror, r: TrustTrapResult, nowIso: string):
  Promise<{ mirror: Mirror; report: TrustTrapRunReport; synced: boolean; saved: boolean }> {
  let local: { snapshot: ArcadeSnapshot; report: TrustTrapRunReport };
  try {
    local = applyTrustTrapResult(m.snapshot, r, r.playedAt ?? nowIso);
  } catch (err) {
    console.warn('[arcade] result refused locally', err);
    return { mirror: m, report: fallbackReport(r, m.snapshot.trustTrap.trustStreak), synced: false, saved: false };
  }

  let base = m;
  if (m.queue.length > 0) {
    base = await flushQueue(api, m);
    if (base.queue.length > 0) {
      // Still offline: keep this one behind the others.
      return { mirror: { snapshot: local.snapshot, queue: [...base.queue, r] }, report: local.report, synced: false, saved: true };
    }
  }

  const res = await api.postTrustTrapResult(r);
  if (res.ok) return { mirror: { snapshot: res.data.snapshot, queue: [] }, report: res.data.report, synced: true, saved: true };
  if (res.status === 0) return { mirror: { snapshot: local.snapshot, queue: [...base.queue, r] }, report: local.report, synced: false, saved: true };
  console.warn(`[arcade] result not saved (${res.status} ${res.error})`);
  return { mirror: base, report: fallbackReport(r, m.snapshot.trustTrap.trustStreak), synced: false, saved: false };
}

/** Sequential; stops at the first offline or 5xx (keeps the rest); drops 4xx; returns the mirror with the server's latest snapshot when the queue empties. */
export async function flushQueue(api: ArcadeApi, m: Mirror): Promise<Mirror> {
  let latest: ArcadeSnapshot | null = null;
  for (let i = 0; i < m.queue.length; i++) {
    const r = m.queue[i]!;
    const res = await api.postTrustTrapResult(r);
    if (res.ok) { latest = res.data.snapshot; continue; }
    if (res.status === 0 || res.status >= 500) return { snapshot: m.snapshot, queue: m.queue.slice(i) }; // offline or server trouble: retry later
    console.warn(`[arcade] queued result dropped (${res.status} ${res.error})`);
  }
  const fresh = await api.getArcadeSnapshot();
  if (fresh.ok) return { snapshot: fresh.data, queue: [] };
  return { snapshot: latest ?? m.snapshot, queue: [] };
}
