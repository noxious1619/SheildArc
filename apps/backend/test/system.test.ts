import { PRESETS, systemStateSchema } from '@shieldarc/shared';
import type { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { addAlert, listAlerts } from '../src/alertsStore';
import { checkPin, clearTokens, requireToken } from '../src/auth';
import { openDb } from '../src/db';
import { countEgress, getEgressCount, installEgressCounter, resetEgressForTests } from '../src/egress';
import { exportLedger, verifyLedger } from '../src/ledger';
import { createRequest, listRequests } from '../src/permissions';
import { recordTrustTrapResult } from '../src/arcadeStore';
import { applyPreset, getPolicy } from '../src/policyStore';
import { seed } from '../src/seed';
import { getMonitorInput, getState, initSystem, resetDemo, setAiEngineOnline, setDevMode, setGracefulPause, setJudgeDemo } from '../src/system';
import { recordHeartbeat, resetTamperForTests } from '../src/tamper';

const NOW = Date.parse('2026-12-16T10:00:00.000Z');
let db: DatabaseSync;
beforeEach(() => {
  clearTokens();
  resetTamperForTests();
  resetEgressForTests();
  db = openDb(':memory:');
  seed(db, { pin: '1234' });
  initSystem(db);
});
afterEach(() => { resetEgressForTests(); vi.unstubAllGlobals(); });

const dirty = () => {
  applyPreset(db, 'senior');
  addAlert(db, { severity: 'critical', source: 'blur', title: 'x', detail: 'y' });
  createRequest(db, { domain: 'instagram.com', reason: 'homework' });
  db.prepare('INSERT INTO usage (domain, date_key, seconds) VALUES (?, ?, ?)').run('instagram.com', '2026-12-16', 900);
};
const count = (t: string) => (db.prepare(`SELECT count(*) AS n FROM ${t}`).get() as { n: number }).n;

test('resetDemo restores kid preset, clears alerts, keeps ledger valid, < 2000 ms', async () => {
  dirty();
  const ledgerBefore = exportLedger(db).length;
  const { ms } = await resetDemo(db);
  expect(ms).toBeLessThan(2000);
  expect(getPolicy(db)).toMatchObject({ preset: 'kid', guards: PRESETS.kid.guards, grants: [] });
  expect([count('alerts'), count('usage'), count('permissions')]).toEqual([0, 0, 0]);
  expect(listAlerts(db)).toEqual([]);
  expect(listRequests(db, 'pending')).toEqual([]);
  expect(exportLedger(db)).toHaveLength(ledgerBefore + 1);
  expect(exportLedger(db).at(-1)).toMatchObject({ kind: 'system', summary: 'Demo reset' });
  expect(verifyLedger(db).ok).toBe(true);
});

test('resetDemo empties the three arcade tables', async () => {
  const r = recordTrustTrapResult(db, { runId: 'run-reset-1', chatId: 'zap', attempts: [['verify'], ['block'], ['block'], ['block']] }, NOW);
  expect(r.report.smartChoices).toBe(4);
  expect([count('arcade_runs'), count('arcade_profile'), count('arcade_game_state')]).toEqual([1, 1, 1]);
  await resetDemo(db);
  expect([count('arcade_runs'), count('arcade_profile'), count('arcade_game_state')]).toEqual([0, 0, 0]);
});

test('policy versions keep rising across a reset', async () => {
  dirty();
  const before = getPolicy(db).version;
  await resetDemo(db);
  expect(getPolicy(db).version).toBe(before + 1);
});

test('the PIN and the signed-in parent survive a reset', async () => {
  const r = checkPin(db, '1234', NOW);
  if (!r.ok) throw new Error('no token');
  await resetDemo(db);
  expect(requireToken(r.token, NOW)).toBe(true);
  expect(checkPin(db, '1234', NOW).ok).toBe(true);
});

test('resetDemo calls warmUp after the data is reset, and a warm-up failure does not fail the reset', async () => {
  dirty();
  let seen = '';
  await resetDemo(db, { warmUp: async () => { seen = getPolicy(db).preset; throw new Error('Ollama is down'); } });
  expect(seen).toBe('kid');
  expect(getPolicy(db).preset).toBe('kid');
});

test('getState parses with the shared schema and has quiet defaults', () => {
  const s = getState(NOW);
  expect(systemStateSchema.parse(s)).toEqual(s);
  expect(s).toEqual({ judgeDemoMode: false, devMode: false, gracefulPauseUntil: null, extensionOnline: false, aiEngineOnline: false, policyLocked: false, egressCount: 0 });
});

test('extensionOnline follows the heartbeat age', () => {
  recordHeartbeat(NOW);
  expect(getState(NOW + 35_000).extensionOnline).toBe(true);
  expect(getState(NOW + 35_001).extensionOnline).toBe(false);
  setJudgeDemo(true);
  expect(getState(NOW + 20_001).extensionOnline).toBe(false);
});

test('modes and the graceful pause survive a backend restart', () => {
  setDevMode(true);
  setJudgeDemo(true);
  setGracefulPause(5, NOW);
  setAiEngineOnline(true);
  initSystem(db); // restart
  expect(getState(NOW)).toMatchObject({ devMode: true, judgeDemoMode: true, gracefulPauseUntil: new Date(NOW + 300_000).toISOString(), aiEngineOnline: false });
  expect(getMonitorInput()).toEqual({ devMode: true, judgeDemoMode: true, gracefulPauseUntil: NOW + 300_000 });
});

test('an expired or cancelled pause reads as null', () => {
  setGracefulPause(5, NOW);
  expect(getState(NOW + 300_001).gracefulPauseUntil).toBeNull();
  setGracefulPause(0, NOW);
  expect(getState(NOW).gracefulPauseUntil).toBeNull();
  expect(() => setGracefulPause(-1, NOW)).toThrow();
});

test('egress ignores localhost', () => {
  countEgress('http://127.0.0.1:11434/v1');
  expect(getEgressCount()).toBe(0);
  countEgress('https://example.com');
  expect(getEgressCount()).toBe(1);
  expect(getState(NOW).egressCount).toBe(1);
});

test('egress treats ::1 and *.localhost as local, but not lookalikes', () => {
  for (const u of ['http://localhost:3000', 'http://[::1]:4000', 'http://social-feed.localhost:4000/x', 'data:text/plain,hi']) countEgress(u);
  expect(getEgressCount()).toBe(0);
  countEgress('https://localhost.example.com');
  countEgress('https://evillocalhost');
  expect(getEgressCount()).toBe(2);
});

test('installEgressCounter wraps fetch once, counts, then delegates', async () => {
  const real = vi.fn(async () => new Response('ok'));
  vi.stubGlobal('fetch', real);
  installEgressCounter();
  installEgressCounter();
  await fetch('https://example.com/a');
  await fetch(new URL('https://example.com/b'));
  await fetch(new Request('http://127.0.0.1:11434/v1'));
  expect(getEgressCount()).toBe(2);
  expect(real).toHaveBeenCalledTimes(3);
});
