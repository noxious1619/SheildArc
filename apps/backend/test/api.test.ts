import type { FastifyInstance } from 'fastify';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { addAlert } from '../src/alertsStore';
import { clearTokens } from '../src/auth';
import { openDb } from '../src/db';
import { getPolicy } from '../src/policyStore';
import { seed } from '../src/seed';
import { buildServer, EXTENSION_ORIGIN } from '../src/server';
import { resetTamperForTests } from '../src/tamper';

let db: DatabaseSync;
let app: FastifyInstance;
let dir: string;

beforeEach(async () => {
  clearTokens();
  resetTamperForTests();
  db = openDb(':memory:');
  seed(db, { pin: '1234' });
  dir = mkdtempSync(join(tmpdir(), 'sa-sandbox-'));
  mkdirSync(join(dir, 'sites', 'social-feed'), { recursive: true });
  writeFileSync(join(dir, 'sites', 'social-feed', 'index.html'), '<h1>feed</h1>');
  writeFileSync(join(dir, 'sites', 'social-feed', 'app.js'), 'console.log(1)');
  writeFileSync(join(dir, 'sites', 'secret.txt'), 'no');
  app = buildServer({ db, sandboxDir: join(dir, 'sites') });
  await app.ready();
});
afterEach(async () => { await app.close(); db.close(); rmSync(dir, { recursive: true, force: true }); });

const pin = (p: string) => app.inject({ method: 'POST', url: '/api/auth/pin', payload: { pin: p } });
const bearer = async () => ({ authorization: `Bearer ${(await pin('1234')).json().token}` });

test('PATCH /api/policy without a token → 401', async () => {
  const r = await app.inject({ method: 'PATCH', url: '/api/policy', payload: { shortsHider: false } });
  expect(r.statusCode).toBe(401);
  expect(getPolicy(db).version).toBe(1);
});

test('with a token → 200 and version+1', async () => {
  const r = await app.inject({ method: 'PATCH', url: '/api/policy', headers: await bearer(), payload: { shortsHider: false } });
  expect(r.statusCode).toBe(200);
  expect(r.json()).toMatchObject({ version: 2, shortsHider: false });
});

test('every 🔒 route refuses a missing or unknown token', async () => {
  for (const [method, url] of [['POST', '/api/policy/preset'], ['POST', '/api/policy/grant'], ['PATCH', '/api/policy'], ['POST', '/api/permissions/x/decision'],
    ['POST', '/api/system/graceful-pause'], ['POST', '/api/system/dev-mode'], ['POST', '/api/system/judge-demo'], ['POST', '/api/system/reset-demo']] as const) {
    expect((await app.inject({ method, url, payload: {} })).statusCode, url).toBe(401);
    expect((await app.inject({ method, url, payload: {}, headers: { authorization: 'Bearer nope' } })).statusCode, url).toBe(401);
  }
});

test('graceful-pause without a token → 401; with one it pauses and is ledgered', async () => {
  const body = { minutes: 5, reason: 'unlock' };
  expect((await app.inject({ method: 'POST', url: '/api/system/graceful-pause', payload: body })).statusCode).toBe(401);
  const r = await app.inject({ method: 'POST', url: '/api/system/graceful-pause', headers: await bearer(), payload: body });
  expect(r.statusCode).toBe(200);
  expect(r.json().gracefulPauseUntil).not.toBeNull();
  const ledger = (await app.inject('/api/ledger')).json() as Array<{ summary: string }>;
  expect(ledger.at(-1)!.summary).toBe('Graceful pause: unlock, 5 min');
  for (const minutes of [0, 31]) {
    const bad = await app.inject({ method: 'POST', url: '/api/system/graceful-pause', headers: await bearer(), payload: { minutes, reason: 'x' } });
    expect(bad.statusCode).toBe(400);
  }
});

test('wrong PIN ×3 → 401, 401, 429', async () => {
  const codes = [];
  for (let i = 0; i < 3; i++) codes.push(await pin('0000'));
  expect(codes.map((r) => r.statusCode)).toEqual([401, 401, 429]);
  expect(codes[0]!.json()).toEqual({ attemptsLeft: 2 });
  expect(codes[2]!.json().lockedUntil).toBeTruthy();
  expect((await pin('1234')).statusCode).toBe(429);
});

test('a malformed PIN is a 400 and costs no attempt', async () => {
  expect((await pin('12')).statusCode).toBe(400);
  expect((await pin('0000')).json()).toEqual({ attemptsLeft: 2 });
});

test('bad input is a 400 without a stack trace', async () => {
  const r = await app.inject({ method: 'POST', url: '/api/policy/preset', headers: await bearer(), payload: { preset: 'nope' } });
  expect(r.statusCode).toBe(400);
  expect(r.body).not.toContain('at ');
  expect((await app.inject('/api/alerts?severity=urgent')).statusCode).toBe(400);
  const broken = await app.inject({ method: 'POST', url: '/api/permissions', headers: { 'content-type': 'application/json' }, payload: '{' });
  expect(broken.statusCode).toBe(400);
});

test('PATCH with no known field → 400 empty patch; nothing written, nothing broadcast', async () => {
  const headers = await bearer();
  const v = getPolicy(db).version;
  for (const payload of [{}, { hacked: true }, { enableArcade: true }]) {
    const r = await app.inject({ method: 'PATCH', url: '/api/policy', headers, payload });
    expect(r.statusCode, JSON.stringify(payload)).toBe(400);
    expect(r.json()).toEqual({ error: 'empty patch' });
  }
  expect(getPolicy(db).version).toBe(v);
  const ledger = (await app.inject('/api/ledger')).json() as Array<{ summary: string }>;
  expect(ledger.some((e) => /no changes/.test(e.summary))).toBe(false);
});

test('preset change, decision, deciding twice → 409, unknown id → 404', async () => {
  const headers = await bearer();
  expect((await app.inject({ method: 'POST', url: '/api/policy/preset', headers, payload: { preset: 'teen' } })).json().preset).toBe('teen');
  const req = (await app.inject({ method: 'POST', url: '/api/permissions', payload: { domain: 'instagram.com', reason: 'arcade' } })).json();
  expect((await app.inject('/api/permissions?status=pending')).json()).toHaveLength(1);
  const decide = (id: string, extraMin = 10) => app.inject({ method: 'POST', url: `/api/permissions/${id}/decision`, headers, payload: { approved: true, extraMin } });
  expect((await decide(req.id, 0)).statusCode).toBe(400);
  expect((await decide(req.id)).json().status).toBe('approved');
  expect(getPolicy(db).grants).toHaveLength(1);
  expect((await decide(req.id)).statusCode).toBe(409);
  expect((await decide('nope')).statusCode).toBe(404);
});

test('dev mode and judge demo change the system state', async () => {
  const headers = await bearer();
  await app.inject({ method: 'POST', url: '/api/system/dev-mode', headers, payload: { enabled: true } });
  await app.inject({ method: 'POST', url: '/api/system/judge-demo', headers, payload: { enabled: true } });
  expect((await app.inject('/api/system/state')).json()).toMatchObject({ devMode: true, judgeDemoMode: true });
});

test('alerts, ledger verify/export and usage read back', async () => {
  addAlert(db, { severity: 'critical', source: 'blur', title: 'Blurred', detail: 'x' });
  expect((await app.inject('/api/alerts?severity=critical&limit=5')).json()).toHaveLength(1);
  expect((await app.inject('/api/ledger/verify')).json()).toEqual({ ok: true, count: 2 });
  const file = await app.inject('/api/ledger/export');
  expect(file.headers['content-disposition']).toBe('attachment; filename="shieldarc-ledger.json"');
  expect(file.json()).toHaveLength(2);
  db.prepare('INSERT INTO usage (domain, date_key, seconds) VALUES (?, ?, ?)').run('instagram.com', '2025-01-02', 90);
  expect((await app.inject('/api/usage?dateKey=2025-01-02')).json()).toEqual([{ domain: 'instagram.com', seconds: 90 }]);
  expect((await app.inject('/api/usage')).json()).toEqual([]);
});

test('CORS: the dashboard and the extension get the header, a sandbox page does not', async () => {
  for (const origin of ['http://localhost:3000', EXTENSION_ORIGIN]) {
    const r = await app.inject({ method: 'OPTIONS', url: '/api/policy', headers: { origin, 'access-control-request-method': 'PATCH' } });
    expect(r.headers['access-control-allow-origin']).toBe(origin);
    expect(r.headers['access-control-allow-methods']).toContain('PATCH');
  }
  const evil = await app.inject({ url: '/api/policy', headers: { origin: 'http://evil.localhost:4000' } });
  expect(evil.headers['access-control-allow-origin']).toBeUndefined();
  expect(EXTENSION_ORIGIN).toBe('chrome-extension://bbdcakcggjcjgnaibpnoolnejfeiiedd');
});

test('a foreign Host header gets nothing (DNS rebinding)', async () => {
  for (const host of ['evil.example.com:4000', '127.0.0.1.evil.com', 'localhost.evil.com']) {
    expect((await app.inject({ url: '/api/policy', headers: { host } })).statusCode).toBe(404);
  }
});

const site = (url: string, host = 'social-feed.localhost:4000', method: 'GET' | 'POST' = 'GET') => app.inject({ method, url, headers: { host } });

test('Host social-feed.localhost:4000 serves its index.html; unknown host → 404', async () => {
  const r = await site('/');
  expect(r.statusCode).toBe(200);
  expect(r.body).toBe('<h1>feed</h1>');
  expect(r.headers['content-type']).toContain('text/html');
  expect((await site('/app.js?v=1')).headers['content-type']).toContain('javascript');
  expect((await site('/', 'nope.localhost:4000')).statusCode).toBe(404);
  expect((await site('/missing.png')).statusCode).toBe(404);
  expect((await site('/api/policy')).statusCode).toBe(404); // a sandbox page never reaches the API on its own host
  expect((await site('/', 'social-feed.localhost:4000', 'POST')).statusCode).toBe(404);
});

test('path traversal out of the site folder → 404', async () => {
  for (const url of ['/..%2fsecret.txt', '/..%5csecret.txt', '/%2e%2e%2fsecret.txt', '/a%00.html', '/%']) {
    const r = await site(url);
    expect(r.body, url).not.toBe('no');
    expect(r.statusCode, url).toBeGreaterThanOrEqual(400);
  }
});
