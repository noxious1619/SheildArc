import { emptyArcadeSnapshot, applyTrustTrapResult, type ArcadeSnapshot, type TrustTrapPostResponse, type TrustTrapResult } from '@shieldarc/shared';
import { expect, test, vi } from 'vitest';
import type { Result } from '../lib/api';
import {
  flushQueue, loadMirror, loadSettings, MIRROR_KEY, saveMirror, saveSettings, SETTINGS_KEY, submitResult, type ArcadeApi, type KV,
} from '../lib/arcade/persistence';

const T0 = '2026-12-20T10:00:00.000Z';
function memory(init: Record<string, string> = {}): KV & { data: Record<string, string> } {
  const data = { ...init };
  return { data, getItem: (k) => data[k] ?? null, setItem: (k, v) => { data[k] = v; }, removeItem: (k) => { delete data[k]; } };
}
const result = (runId: string, chatId: TrustTrapResult['chatId'] = 'zap'): TrustTrapResult =>
  ({ runId, chatId, attempts: chatId === 'zap' ? [['verify'], ['block'], ['block'], ['block']] : [['reply'], ['reply'], ['reply'], ['reply']], playedAt: T0 });
const OFFLINE = { ok: false as const, status: 0, error: 'offline' };

/** A fake backend: applies results with the shared reducer unless told to answer otherwise. */
function fakeApi(answers: Array<'ok' | 'offline' | 409 | 400 | 500 | 503> = []) {
  let snap: ArcadeSnapshot = emptyArcadeSnapshot(T0);
  const posted: string[] = [];
  const api: ArcadeApi = {
    getArcadeSnapshot: vi.fn(async (): Promise<Result<ArcadeSnapshot>> => (answers[0] === 'offline' ? OFFLINE : { ok: true, data: snap })),
    postTrustTrapResult: vi.fn(async (r: TrustTrapResult): Promise<Result<TrustTrapPostResponse>> => {
      const a = answers.length > 1 ? answers.shift()! : answers[0] ?? 'ok';
      if (a === 'offline') return OFFLINE;
      if (typeof a === 'number') return { ok: false, status: a, error: 'nope' };
      posted.push(r.runId);
      const out = applyTrustTrapResult(snap, r, T0);
      snap = out.snapshot;
      return { ok: true, data: { snapshot: snap, report: out.report, duplicate: false } };
    }),
  };
  return { api, posted, answers, server: () => snap };
}

test('corrupt or missing mirror → empty snapshot and queue; save/load round-trips', () => {
  expect(loadMirror(memory(), T0)).toEqual({ snapshot: emptyArcadeSnapshot(T0), queue: [] });
  expect(loadMirror(memory({ [MIRROR_KEY]: '{not json' }), T0).queue).toEqual([]);
  expect(loadMirror(memory({ [MIRROR_KEY]: JSON.stringify({ snapshot: { nope: 1 }, queue: [] }) }), T0).snapshot.profile.shieldCoins).toBe(0);
  const kv = memory();
  const m = { snapshot: applyTrustTrapResult(emptyArcadeSnapshot(T0), result('run-0001'), T0).snapshot, queue: [result('run-0002', 'riya')] };
  saveMirror(kv, m);
  expect(loadMirror(kv, T0)).toEqual(m);
});

test('settings default to false, false, easy and persist', () => {
  expect(loadSettings(memory())).toEqual({ muted: false, seenHowTo: false, difficultyView: 'easy' });
  expect(loadSettings(memory({ [SETTINGS_KEY]: 'junk' }))).toEqual({ muted: false, seenHowTo: false, difficultyView: 'easy' });
  const kv = memory();
  saveSettings(kv, { muted: true, seenHowTo: true, difficultyView: 'hard' });
  expect(loadSettings(kv)).toEqual({ muted: true, seenHowTo: true, difficultyView: 'hard' });
});

test('submit online → server snapshot and report, synced', async () => {
  const f = fakeApi();
  const out = await submitResult(f.api, { snapshot: emptyArcadeSnapshot(T0), queue: [] }, result('run-0001'), T0);
  expect(out).toMatchObject({ synced: true, saved: true });
  expect(out.mirror).toEqual({ snapshot: f.server(), queue: [] });
  expect(out.report).toMatchObject({ smartChoices: 4, coinsEarned: 50, newBadges: ['password-guardian'] });
});

test('submit offline → queued, local snapshot and report, not synced', async () => {
  const f = fakeApi(['offline']);
  const out = await submitResult(f.api, { snapshot: emptyArcadeSnapshot(T0), queue: [] }, result('run-0001'), T0);
  expect(out).toMatchObject({ synced: false, saved: true });
  expect(out.mirror.queue.map((r) => r.runId)).toEqual(['run-0001']);
  expect(out.mirror.snapshot.profile.shieldCoins).toBe(70);
  expect(out.report.coinsEarned).toBe(50);
});

test('409/400/500 on submit → not queued, mirror unchanged, local report', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const f = fakeApi([409]);
  const m = { snapshot: emptyArcadeSnapshot(T0), queue: [] };
  const out = await submitResult(f.api, m, result('run-0001'), T0);
  expect(out.mirror).toBe(m);
  expect(out).toMatchObject({ synced: false, saved: false, report: { smartChoices: 4, coinsEarned: 0, newBadges: [], bonusCoins: 0 } });
  warn.mockRestore();
});

test('a locally locked chat (Sky) is not posted and never throws', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const f = fakeApi();
  const m = { snapshot: emptyArcadeSnapshot(T0), queue: [] };
  const sky: TrustTrapResult = { runId: 'run-sky1', chatId: 'sky', attempts: [['block'], ['block'], ['block'], ['block']] };
  const out = await submitResult(f.api, m, sky, T0);
  expect(out).toMatchObject({ mirror: m, synced: false, report: { coinsEarned: 0 } });
  expect(f.api.postTrustTrapResult).not.toHaveBeenCalled();
  warn.mockRestore();
});

test('flush stops at offline and resumes in order, drops 4xx', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const queue = [result('run-0001'), result('run-0002', 'riya'), result('run-0003', 'riya')];
  const m = { snapshot: emptyArcadeSnapshot(T0), queue };
  const f = fakeApi(['ok', 'offline']);
  const half = await flushQueue(f.api, m);
  expect(half.queue.map((r) => r.runId)).toEqual(['run-0002', 'run-0003']);
  expect(f.posted).toEqual(['run-0001']);
  f.answers.splice(0, f.answers.length, 400, 'ok');
  const done = await flushQueue(f.api, half);
  expect(done.queue).toEqual([]);
  expect(f.posted).toEqual(['run-0001', 'run-0003']);
  expect(done.snapshot).toEqual(f.server());
  warn.mockRestore();
});

test('submit with an older queue flushes it first, in order', async () => {
  const f = fakeApi();
  const out = await submitResult(f.api, { snapshot: emptyArcadeSnapshot(T0), queue: [result('run-0001')] }, result('run-0002', 'riya'), T0);
  expect(f.posted).toEqual(['run-0001', 'run-0002']);
  expect(out).toMatchObject({ synced: true, mirror: { queue: [] } });
});

test('submit 500 is not saved either', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const f = fakeApi([500]);
  const out = await submitResult(f.api, { snapshot: emptyArcadeSnapshot(T0), queue: [] }, result('run-0001'), T0);
  expect(out).toMatchObject({ saved: false, synced: false, mirror: { queue: [] }, report: { coinsEarned: 0 } });
  warn.mockRestore();
});

test('flush stops at a 5xx and keeps the rest of the queue', async () => {
  const queue = [result('run-0001'), result('run-0002', 'riya')];
  const f = fakeApi(['ok', 503]);
  const out = await flushQueue(f.api, { snapshot: emptyArcadeSnapshot(T0), queue });
  expect(out.queue.map((r) => r.runId)).toEqual(['run-0002']);
  expect(f.posted).toEqual(['run-0001']);
});
