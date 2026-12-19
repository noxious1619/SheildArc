import { serverMsgSchema, type ServerMsg } from '@shieldarc/shared';
import type { FastifyInstance } from 'fastify';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import type { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, expect, test } from 'vitest';
import WebSocket from 'ws';
import { clearTokens } from '../src/auth';
import { openDb } from '../src/db';
import { exportLedger, verifyLedger } from '../src/ledger';
import { createRequest } from '../src/permissions';
import { seed } from '../src/seed';
import { buildServer } from '../src/server';
import { setDevMode, setJudgeDemo } from '../src/system';
import { resetTamperForTests } from '../src/tamper';
import { fetchablePort } from './fetchablePort';

let db: DatabaseSync;
let app: FastifyInstance;
let clock = Date.parse('2026-12-15T10:00:00.000Z');
const sockets: WebSocket[] = [];

beforeEach(async () => {
  clearTokens();
  resetTamperForTests();
  clock = Date.parse('2026-12-15T10:00:00.000Z');
  db = openDb(':memory:');
  seed(db, { pin: '1234' });
  app = buildServer({ db, sandboxDir: 'unused', now: () => clock });
  await app.ready();
});
afterEach(async () => {
  for (const s of sockets.splice(0)) s.terminate();
  await app.close();
  db.close();
});

const bearer = async () => ({
  authorization: `Bearer ${(await app.inject({ method: 'POST', url: '/api/auth/pin', payload: { pin: '1234' } })).json().token}`,
});
const ledger = () => exportLedger(db);
const lastEntry = () => ledger().at(-1)!;
const tick = (ms = 5) => new Promise((r) => setTimeout(r, ms));

test('a preset switch appends exactly one ledger entry', async () => {
  const before = ledger().length;
  const r = await app.inject({ method: 'POST', url: '/api/policy/preset', headers: await bearer(), payload: { preset: 'senior' } });
  expect(ledger().length).toBe(before + 1);
  expect(lastEntry()).toMatchObject({ kind: 'policy', summary: 'Preset set to Senior', data: { version: r.json().version, preset: 'senior' } });
  expect(verifyLedger(db).ok).toBe(true);
});

test('a PATCH appends one entry naming the changed keys', async () => {
  const before = ledger().length;
  const r = await app.inject({ method: 'PATCH', url: '/api/policy', headers: await bearer(), payload: { shortsHider: false, sensitivity: 'balanced' } });
  expect(r.statusCode).toBe(200);
  expect(ledger().length).toBe(before + 1);
  expect(lastEntry()).toMatchObject({ kind: 'policy', summary: 'Policy updated: sensitivity, shortsHider', data: { version: r.json().version, keys: ['sensitivity', 'shortsHider'] } });
  expect(verifyLedger(db).ok).toBe(true);
});

test('a rejected PATCH leaves no ledger entry', async () => {
  const before = ledger().length;
  const r = await app.inject({ method: 'PATCH', url: '/api/policy', headers: await bearer(), payload: { sensitivity: 'nope' } });
  expect(r.statusCode).toBe(400);
  expect(ledger().length).toBe(before);
});

test('approve and deny each append exactly one entry, and no alert is raised', async () => {
  const headers = await bearer();
  const a = createRequest(db, { domain: 'instagram.com', reason: 'homework' }, clock);
  const b = createRequest(db, { domain: 'tiktok.com', reason: 'homework' }, clock);
  const before = ledger().length;
  await app.inject({ method: 'POST', url: `/api/permissions/${a.id}/decision`, headers, payload: { approved: true, extraMin: 10 } });
  expect(ledger().length).toBe(before + 1);
  expect(lastEntry()).toMatchObject({ kind: 'policy', summary: 'Ask Permission approved: instagram.com +10 min', data: { id: a.id, domain: 'instagram.com', approved: true, extraMin: 10 } });
  await app.inject({ method: 'POST', url: `/api/permissions/${b.id}/decision`, headers, payload: { approved: false, extraMin: 0 } });
  expect(ledger().length).toBe(before + 2);
  expect(lastEntry()).toMatchObject({ summary: 'Ask Permission denied: tiktok.com', data: { id: b.id, domain: 'tiktok.com', approved: false, extraMin: 0 } });
  expect(verifyLedger(db).ok).toBe(true);
  const alerts = (await app.inject('/api/alerts')).json() as unknown[];
  expect(alerts).toEqual([]);
});

test('a decision that fails leaves no ledger entry', async () => {
  const before = ledger().length;
  const r = await app.inject({ method: 'POST', url: '/api/permissions/nope/decision', headers: await bearer(), payload: { approved: true, extraMin: 5 } });
  expect(r.statusCode).toBe(404);
  expect(ledger().length).toBe(before);
});

test('Dev Mode and Judge Mode changes are ledgered as kind system; no change, no entry', async () => {
  const before = ledger().length;
  setDevMode(true);
  expect(lastEntry()).toMatchObject({ kind: 'system', summary: 'Dev Mode turned on', data: { enabled: true } });
  setDevMode(true);
  expect(ledger().length).toBe(before + 1);
  setDevMode(false);
  setJudgeDemo(true);
  expect(lastEntry()).toMatchObject({ kind: 'system', summary: 'Judge Demo Mode turned on' });
  expect(ledger().length).toBe(before + 3);
  expect(verifyLedger(db).ok).toBe(true);
  expect((await app.inject('/api/alerts')).json()).toEqual([]);
});

test('the dev-mode route ledgers through the same path', async () => {
  const before = ledger().length;
  await app.inject({ method: 'POST', url: '/api/system/dev-mode', headers: await bearer(), payload: { enabled: true } });
  expect(ledger().length).toBe(before + 1);
});

test('POST /api/policy/grant without a token → 401, nothing written', async () => {
  const before = ledger().length;
  const r = await app.inject({ method: 'POST', url: '/api/policy/grant', payload: { domain: 'instagram.com', extraMin: 5 } });
  expect(r.statusCode).toBe(401);
  expect(ledger().length).toBe(before);
});

test('a grant adds today\'s grant, bumps the version and ledgers it', async () => {
  const v0 = (await app.inject('/api/policy')).json().version as number;
  const r = await app.inject({ method: 'POST', url: '/api/policy/grant', headers: await bearer(), payload: { domain: 'www.Instagram.com', extraMin: 5 } });
  expect(r.statusCode).toBe(200);
  const p = r.json();
  expect(p.version).toBe(v0 + 1);
  expect(p.grants.at(-1)).toEqual({ domain: 'instagram.com', extraMin: 5, dateKey: '2026-12-15', expiresAt: '2026-12-15T10:05:00.000Z' });
  expect(lastEntry()).toMatchObject({ kind: 'policy', summary: 'Added 5 min for instagram.com' });
  expect(verifyLedger(db).ok).toBe(true);
});

test('in Judge Mode a 5 min grant expires after 10 s', async () => {
  setJudgeDemo(true);
  const r = await app.inject({ method: 'POST', url: '/api/policy/grant', headers: await bearer(), payload: { domain: 'instagram.com', extraMin: 5 } });
  expect(r.json().grants.at(-1).expiresAt).toBe('2026-12-15T10:00:10.000Z');
});

test('a grant rejects a bad domain or minutes outside 1–240', async () => {
  const headers = await bearer();
  for (const payload of [{ domain: 'not a domain', extraMin: 5 }, { domain: 'instagram.com', extraMin: 0 }, { domain: 'instagram.com', extraMin: 241 }, { domain: 'instagram.com', extraMin: 1.5 }]) {
    expect((await app.inject({ method: 'POST', url: '/api/policy/grant', headers, payload })).statusCode, JSON.stringify(payload)).toBe(400);
  }
});

// ---- sync timing ----

async function extension() {
  await app.listen({ host: '127.0.0.1', port: await fetchablePort() });
  const ws = new WebSocket(`ws://127.0.0.1:${(app.server.address() as AddressInfo).port}/ws`);
  sockets.push(ws);
  const inbox: ServerMsg[] = [];
  ws.on('message', (d) => inbox.push(serverMsgSchema.parse(JSON.parse(String(d)))));
  await once(ws, 'open');
  ws.send(JSON.stringify({ type: 'hello', client: 'extension', policyVersion: 0 }));
  for (let i = 0; i < 100 && inbox.length < 2; i++) await tick();
  inbox.length = 0;
  const beat = (policyVersion: number, dnrRuleCount = 4) => ws.send(JSON.stringify({ type: 'heartbeat', at: new Date(clock).toISOString(), policyVersion, dnrRuleCount }));
  const systems = () => inbox.filter((m) => m.type === 'system').map((m) => (m as Extract<ServerMsg, { type: 'system' }>).state);
  return { inbox, beat, systems };
}

test('a heartbeat carrying the new version → one system broadcast with syncMs; repeats stay quiet', async () => {
  const ext = await extension();
  const r = await app.inject({ method: 'POST', url: '/api/policy/preset', headers: await bearer(), payload: { preset: 'senior' } });
  const version = r.json().version as number;
  clock += 230;
  ext.beat(version, 4);
  for (let i = 0; i < 100 && ext.systems().length === 0; i++) await tick();
  expect(ext.systems()).toHaveLength(1);
  expect(ext.systems()[0]!.sync).toEqual({ appliedVersion: version, syncMs: 230, dnrRuleCount: 4, at: new Date(clock).toISOString() });
  expect((await app.inject('/api/system/state')).json().sync.syncMs).toBe(230);

  clock += 10_000;
  ext.beat(version, 4);
  ext.beat(version, 4);
  await tick(100);
  expect(ext.systems()).toHaveLength(1);
});

test('a heartbeat with an older version is not an acknowledgement', async () => {
  const ext = await extension();
  const r = await app.inject({ method: 'POST', url: '/api/policy/preset', headers: await bearer(), payload: { preset: 'teen' } });
  const version = r.json().version as number;
  clock += 100;
  ext.beat(version - 1);
  await tick(100);
  expect(ext.systems()).toHaveLength(0);
  expect((await app.inject('/api/system/state')).json().sync).toBeUndefined();
  clock += 50;
  ext.beat(version);
  for (let i = 0; i < 100 && ext.systems().length === 0; i++) await tick();
  expect(ext.systems()[0]!.sync?.syncMs).toBe(150);
});

test('the next policy version is measured from its own write', async () => {
  const ext = await extension();
  const headers = await bearer();
  const a = (await app.inject({ method: 'POST', url: '/api/policy/preset', headers, payload: { preset: 'senior' } })).json().version as number;
  clock += 40; ext.beat(a);
  for (let i = 0; i < 100 && ext.systems().length < 1; i++) await tick();
  clock += 5000;
  const b = (await app.inject({ method: 'PATCH', url: '/api/policy', headers, payload: { shortsHider: false } })).json().version as number;
  clock += 310; ext.beat(b, 6);
  for (let i = 0; i < 100 && ext.systems().length < 2; i++) await tick();
  expect(ext.systems().map((s) => s.sync?.syncMs)).toEqual([40, 310]);
  expect(ext.systems()[1]!.sync?.dnrRuleCount).toBe(6);
});
