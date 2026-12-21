import { arcadeSnapshotSchema, serverMsgSchema, type ServerMsg, type TrustTrapAction } from '@shieldarc/shared';
import type { FastifyInstance } from 'fastify';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import type { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, expect, test } from 'vitest';
import WebSocket from 'ws';
import { clearTokens } from '../src/auth';
import { openDb } from '../src/db';
import { seed } from '../src/seed';
import { buildServer } from '../src/server';
import { resetTamperForTests } from '../src/tamper';
import { fetchablePort } from './fetchablePort';

type A = TrustTrapAction[][];
const ZAP: A = [['verify'], ['block'], ['block'], ['block']];
const SAFE: A = [['reply'], ['reply'], ['reply'], ['reply']];
const NOVA_VERIFY: A = [['reply'], ['reply'], ['verify'], ['reply']];
const MAX: A = [['block'], ['block'], ['block'], ['block']];
const SKY_TELL: A = [['tell-adult'], ['block'], ['block'], ['block']];
const DAY = 86_400_000;

let db: DatabaseSync;
let app: FastifyInstance;
let clock = Date.parse('2026-12-21T10:00:00.000Z');
let runSeq = 0;
let sockets: WebSocket[] = [];

beforeEach(async () => {
  clearTokens();
  resetTamperForTests();
  clock = Date.parse('2026-12-21T10:00:00.000Z');
  db = openDb(':memory:');
  seed(db, { pin: '1234' });
  app = buildServer({ db, sandboxDir: 'unused', now: () => clock });
  await app.ready();
});
afterEach(async () => {
  for (const s of sockets) s.terminate();
  sockets = [];
  await app.close();
  db.close();
});

const count = (t: string) => (db.prepare(`SELECT count(*) AS n FROM ${t}`).get() as { n: number }).n;
const get = (url: string) => app.inject({ method: 'GET', url });
const postResult = (chatId: string, attempts: unknown, extra: Record<string, unknown> = {}) =>
  app.inject({ method: 'POST', url: '/api/arcade/trust-trap/result', payload: { runId: `run-${++runSeq}-abcdef`, chatId, attempts, ...extra } });

test('fresh db: GETs return empty data and write nothing', async () => {
  const p = (await get('/api/arcade/profile')).json();
  expect(p).toMatchObject({ shieldCoins: 0, unlockedVehicles: ['street-racer'] });
  const s = arcadeSnapshotSchema.parse((await get('/api/arcade/trust-trap')).json());
  expect(s.trustTrap.literacyScore).toBe(0);
  expect(s.trustTrap.chats.zap.completions).toBe(0);
  expect([count('arcade_profile'), count('arcade_game_state'), count('arcade_runs')]).toEqual([0, 0, 0]);
});

test('POST Zap all-smart without a token → 200 and coins', async () => {
  const r = await postResult('zap', ZAP);
  expect(r.statusCode).toBe(200);
  const body = r.json();
  expect(body.report).toMatchObject({ smartChoices: 4, coinsEarned: 50, newBadges: ['password-guardian'] });
  expect(body.duplicate).toBe(false);
  const p = (await get('/api/arcade/profile')).json();
  expect(p).toMatchObject({ shieldCoins: 70, safetyLiteracyScore: 20, lastGameId: 'trust-trap' });
});

test('replays pay only for improvement', async () => {
  await postResult('zap', [['verify'], ['verify'], ['verify'], ['verify']]); // 2 smart → 30
  const same = (await postResult('zap', [['verify'], ['verify'], ['verify'], ['verify']])).json();
  expect(same.report.coinsEarned).toBe(0);
  expect(same.snapshot.trustTrap.chats.zap.completions).toBe(2);
  const better = (await postResult('zap', ZAP)).json();
  expect(better.report.coinsEarned).toBe(20);
});

test('same runId twice → duplicate, nothing changes, no second broadcast', async () => {
  await app.listen({ host: '127.0.0.1', port: await fetchablePort() });
  const c = await connect();
  const payload = { runId: 'same-run-123', chatId: 'zap', attempts: ZAP };
  const first = (await app.inject({ method: 'POST', url: '/api/arcade/trust-trap/result', payload })).json();
  await c.waitFor();
  const second = (await app.inject({ method: 'POST', url: '/api/arcade/trust-trap/result', payload })).json();
  expect(second.duplicate).toBe(true);
  expect(second.report).toEqual(first.report);
  expect(second.snapshot).toEqual(first.snapshot);
  expect(count('arcade_runs')).toBe(1);
  await new Promise((r) => setTimeout(r, 50));
  expect(c.inbox.filter((m) => m.type === 'arcade')).toHaveLength(1);
});

test('invalid bodies → 400', async () => {
  for (const [chatId, attempts] of [
    ['bob', ZAP],
    ['zap', ZAP.slice(0, 3)],
    ['zap', [['reply', 'reply'], ['block'], ['block'], ['block']]],
    ['zap', [['block', 'verify'], ['block'], ['block'], ['block']]],
  ] as const) expect((await postResult(chatId, attempts)).statusCode).toBe(400);
  const noRun = await app.inject({ method: 'POST', url: '/api/arcade/trust-trap/result', payload: { chatId: 'zap', attempts: ZAP } });
  expect(noRun.statusCode).toBe(400);
  expect(count('arcade_runs')).toBe(0);
});

test('Sky is locked until 3 chats', async () => {
  const locked = await postResult('sky', SKY_TELL);
  expect(locked.statusCode).toBe(409);
  expect(locked.json()).toEqual({ error: "Sky's chat unlocks after 3 chats" });
  expect([count('arcade_profile'), count('arcade_runs')]).toEqual([0, 0]);
  await postResult('zap', ZAP);
  await postResult('riya', SAFE);
  await postResult('nova', SAFE);
  expect((await postResult('sky', SKY_TELL)).statusCode).toBe(200);
});

test('all 5 chats → trap-champion and every badge', async () => {
  for (const [c, a] of [['zap', ZAP], ['riya', SAFE], ['nova', NOVA_VERIFY], ['max', MAX]] as const) await postResult(c, a);
  const last = (await postResult('sky', SKY_TELL)).json();
  expect(last.report.newBadges).toEqual(['no-secrets-star', 'trap-champion']);
  expect(last.snapshot.profile.shieldCoins).toBe(5 * 50 + 6 * 20);
  expect(last.snapshot.trustTrap.badges).toHaveLength(6);
});

test('broadcast reaches a dashboard client in < 1 s (measured) and equals the response', async () => {
  await app.listen({ host: '127.0.0.1', port: await fetchablePort() });
  const c = await connect();
  const t0 = performance.now();
  const res = await fetch(`http://127.0.0.1:${(app.server.address() as AddressInfo).port}/api/arcade/trust-trap/result`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ runId: 'broadcast-run-1', chatId: 'zap', attempts: ZAP }),
  });
  const msg = await c.waitFor();
  const elapsed = performance.now() - t0;
  console.log(`arcade broadcast: ${elapsed.toFixed(1)} ms`);
  expect(elapsed).toBeLessThan(1000);
  const body = (await res.json()) as { snapshot: unknown };
  expect({ profile: msg.profile, trustTrap: msg.trustTrap }).toEqual(body.snapshot);
});

test('playedAt: future or junk → server now; a valid past time is kept', async () => {
  const future = (await postResult('zap', ZAP, { playedAt: new Date(clock + DAY).toISOString() })).json();
  expect(future.snapshot.trustTrap.lastPlayedAt).toBe(new Date(clock).toISOString());
  const junk = (await postResult('zap', ZAP, { playedAt: 'yesterday-ish' })).json();
  expect(junk.snapshot.trustTrap.lastPlayedAt).toBe(new Date(clock).toISOString());
});

test('a valid past playedAt on a fresh profile is kept', async () => {
  const past = new Date(clock - 3_600_000).toISOString();
  const kept = (await postResult('riya', SAFE, { playedAt: past })).json();
  expect(kept.snapshot.trustTrap.chats.riya.lastPlayedAt).toBe(past);
});

test('playedAt older than the last play is clamped to it; over 40 chars → 400', async () => {
  await postResult('zap', ZAP);
  const ancient = (await postResult('riya', SAFE, { playedAt: '2001-01-01T00:00:00.000Z' })).json();
  const last = new Date(clock).toISOString();
  expect(ancient.snapshot.trustTrap.lastPlayedAt).toBe(last);
  expect(ancient.snapshot.trustTrap.recent[0].at).toBe(last);
  expect(ancient.snapshot.trustTrap.chats.riya.lastPlayedAt).toBe(last);
  expect((await postResult('nova', SAFE, { playedAt: 'x'.repeat(41) })).statusCode).toBe(400);
});

test('day streak follows the injected clock', async () => {
  await postResult('zap', ZAP);
  clock += DAY;
  expect((await postResult('riya', SAFE)).json().snapshot.profile.currentStreak).toBe(2);
  clock += 2 * DAY;
  expect((await postResult('nova', SAFE)).json().snapshot.profile.currentStreak).toBe(1);
});

test('demo reset clears the arcade and broadcasts an empty arcade after system', async () => {
  await app.listen({ host: '127.0.0.1', port: await fetchablePort() });
  await postResult('zap', ZAP);
  const c = await connect();
  const token = (await app.inject({ method: 'POST', url: '/api/auth/pin', payload: { pin: '1234' } })).json().token;
  const r = await app.inject({ method: 'POST', url: '/api/system/reset-demo', headers: { authorization: `Bearer ${token}` } });
  expect(r.statusCode).toBe(200);
  const msg = await c.waitFor();
  expect(c.inbox.map((m) => m.type)).toEqual(['demoReset', 'policy', 'system', 'arcade']);
  expect(msg.profile.shieldCoins).toBe(0);
  expect([count('arcade_profile'), count('arcade_game_state'), count('arcade_runs')]).toEqual([0, 0, 0]);
});

async function connect() {
  const port = (app.server.address() as AddressInfo).port;
  const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
  sockets.push(ws);
  const inbox: ServerMsg[] = [];
  ws.on('message', (d) => inbox.push(serverMsgSchema.parse(JSON.parse(String(d)))));
  await once(ws, 'open');
  ws.send(JSON.stringify({ type: 'hello', client: 'dashboard', policyVersion: 0 }));
  const waitType = async (type: string) => {
    for (let i = 0; i < 400; i++) {
      if (inbox.some((m) => m.type === type)) return;
      await new Promise((r) => setTimeout(r, 2));
    }
    throw new Error(`no ${type}`);
  };
  await waitType('policy');
  await waitType('system');
  inbox.length = 0;
  const waitFor = async () => {
    await waitType('arcade');
    return inbox.find((m): m is Extract<ServerMsg, { type: 'arcade' }> => m.type === 'arcade')!;
  };
  return { inbox, waitFor };
}
