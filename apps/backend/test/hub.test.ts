import { serverMsgSchema, type ServerMsg } from '@shieldarc/shared';
import type { FastifyInstance } from 'fastify';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import type { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import WebSocket from 'ws';
import { clearTokens } from '../src/auth';
import { openDb } from '../src/db';
import { seed } from '../src/seed';
import { buildServer, EXTENSION_ORIGIN, type ServerOptions } from '../src/server';
import { resetTamperForTests } from '../src/tamper';
import { fetchablePort } from './fetchablePort';

let db: DatabaseSync;
let app: FastifyInstance;
let base: string;
let sockets: WebSocket[] = [];

async function start(monitor?: ServerOptions['monitor']) {
  app = buildServer({ db, sandboxDir: 'unused', monitor });
  await app.listen({ host: '127.0.0.1', port: await fetchablePort() });
  base = `127.0.0.1:${(app.server.address() as AddressInfo).port}`;
}
beforeEach(() => {
  clearTokens();
  resetTamperForTests();
  db = openDb(':memory:');
  seed(db, { pin: '1234' });
});
afterEach(async () => {
  for (const s of sockets) s.terminate();
  sockets = [];
  await app.close();
  db.close();
  vi.useRealTimers();
});

const tick = () => new Promise((r) => setTimeout(r, 5));

async function connect(client: 'extension' | 'dashboard' = 'extension', origin?: string) {
  const ws = new WebSocket(`ws://${base}/ws`, origin ? { origin } : {});
  sockets.push(ws);
  const inbox: ServerMsg[] = [];
  ws.on('message', (d) => inbox.push(serverMsgSchema.parse(JSON.parse(String(d)))));
  await once(ws, 'open');
  const waitFor = async <T extends ServerMsg['type']>(type: T, where: (m: Extract<ServerMsg, { type: T }>) => boolean = () => true) => {
    for (let i = 0; i < 300; i++) {
      const found = inbox.find((m): m is Extract<ServerMsg, { type: T }> => m.type === type && where(m as never));
      if (found) return found;
      await tick();
    }
    throw new Error(`no ${type} message; got ${inbox.map((m) => m.type).join(',')}`);
  };
  const send = (m: unknown) => ws.send(typeof m === 'string' ? m : JSON.stringify(m));
  send({ type: 'hello', client, policyVersion: 0 });
  await waitFor('policy');
  await waitFor('system');
  inbox.length = 0;
  return { ws, inbox, send, waitFor };
}

const http = (path: string, init: RequestInit = {}) => fetch(`http://${base}${path}`, init);
const post = (path: string, body: unknown, token?: string, method = 'POST') => http(path, {
  method, body: JSON.stringify(body),
  headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
});
const login = async () => ((await (await post('/api/auth/pin', { pin: '1234' })).json()) as { token: string }).token;
const alerts = async () => (await (await http('/api/alerts')).json()) as Array<{ title: string; at: string }>;
const alert = { severity: 'medium', source: 'blur', title: 'Image hidden', detail: 'x' };

test('invalid messages are ignored and the connection stays open', async () => {
  await start();
  const c = await connect();
  for (const bad of ['not json', '{}', { type: 'alert', alert: { severity: 'x' } }, { type: 'nope' }]) c.send(bad);
  c.send({ type: 'alert', alert });
  await c.waitFor('alert');
  expect(c.ws.readyState).toBe(WebSocket.OPEN);
  expect(await alerts()).toHaveLength(1);
});

test('a policy change reaches a connected ws client in < 1000 ms', async () => {
  await start();
  const c = await connect();
  const token = await login();
  const started = Date.now();
  const res = await post('/api/policy', { shortsHider: false }, token, 'PATCH');
  const msg = await c.waitFor('policy');
  expect(Date.now() - started).toBeLessThan(1000);
  expect(res.status).toBe(200);
  expect(msg.policy).toMatchObject({ version: 2, shortsHider: false });
});

test('alert over ws appears in GET /api/alerts and reaches every client once', async () => {
  await start();
  const ext = await connect();
  const dash = await connect('dashboard');
  ext.send({ type: 'alert', alert });
  await dash.waitFor('alert');
  await tick();
  expect(dash.inbox.filter((m) => m.type === 'alert')).toHaveLength(1);
  expect((await alerts()).map((a) => a.title)).toEqual(['Image hidden']);
});

test('queued alert with queuedAt keeps its original time; a future or junk one becomes now', async () => {
  await start();
  const c = await connect();
  c.send({ type: 'alert', alert: { ...alert, title: 'old' }, queuedAt: '2026-01-02T03:04:05.000Z' });
  c.send({ type: 'alert', alert: { ...alert, title: 'future' }, queuedAt: '2099-01-01T00:00:00.000Z' });
  c.send({ type: 'alert', alert: { ...alert, title: 'junk' }, queuedAt: 'yesterday-ish' });
  await c.waitFor('alert', (m) => m.alert.title === 'junk');
  const at = Object.fromEntries((await alerts()).map((a) => [a.title, a.at]));
  expect(at.old).toBe('2026-01-02T03:04:05.000Z');
  for (const t of ['future', 'junk']) expect(Math.abs(Date.now() - Date.parse(at[t]!))).toBeLessThan(5000);
});

test('askPermission → dashboard receives permissionRequest; approval sends the decision then the policy', async () => {
  await start();
  const ext = await connect();
  const dash = await connect('dashboard');
  ext.send({ type: 'askPermission', domain: 'instagram.com', reason: 'homework' });
  const { request } = await dash.waitFor('permissionRequest');
  expect(request).toMatchObject({ domain: 'instagram.com', status: 'pending' });
  ext.inbox.length = 0;
  await post(`/api/permissions/${request.id}/decision`, { approved: true, extraMin: 10 }, await login());
  await ext.waitFor('policy');
  expect(ext.inbox.map((m) => m.type)).toEqual(['permissionDecision', 'policy']);
  expect(ext.inbox[0]).toMatchObject({ approved: true, extraMin: 10, domain: 'instagram.com' });
});

test('a failed PIN attempt is broadcast as an alert', async () => {
  await start();
  const dash = await connect('dashboard');
  await post('/api/auth/pin', { pin: '0000' });
  expect((await dash.waitFor('alert')).alert.source).toBe('pin');
});

test('usage keeps the highest running total, so a stale queued value cannot lower it', async () => {
  await start();
  const c = await connect();
  const usage = (seconds: number) => c.send({ type: 'usage', domain: 'instagram.com', dateKey: '2026-12-16', seconds });
  usage(120); usage(60); usage(125.4);
  c.send({ type: 'alert', alert }); // marks that the usage messages were handled
  await c.waitFor('alert');
  expect(await (await http('/api/usage?dateKey=2026-12-16')).json()).toEqual([{ domain: 'instagram.com', seconds: 125 }]);
});

test('reset-demo: the client receives demoReset, then policy, then system, then arcade', async () => {
  await start();
  const c = await connect();
  const res = await post('/api/system/reset-demo', {}, await login());
  expect(res.status).toBe(200);
  expect(await res.json()).toHaveProperty('ms');
  const arcade = await c.waitFor('arcade');
  expect(c.inbox.map((m) => m.type)).toEqual(['demoReset', 'policy', 'system', 'arcade']);
  expect(arcade.trustTrap?.chats.zap.completions).toBe(0);
});

test('WS upgrade: the extension and dashboard origins are accepted, others refused', async () => {
  await start();
  await connect('extension', EXTENSION_ORIGIN);
  await connect('dashboard', 'http://localhost:3000');
  for (const origin of ['http://evil.localhost:4000', 'https://example.com', 'null']) {
    const ws = new WebSocket(`ws://${base}/ws`, { origin });
    const [err] = (await once(ws, 'error')) as [Error];
    expect(err.message).toContain('403');
  }
});

test('a heartbeat after a tamper fire → system with extensionOnline: true', async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
  await start({ isChromeRunning: async () => true, readChromePolicies: async () => ({ incognito: null, guest: null, safeSearch: null, blocklistHasExtensions: false, edgeBlocked: false }) });
  const c = await connect();
  const beat = () => c.send({ type: 'heartbeat', at: new Date().toISOString(), policyVersion: 1, dnrRuleCount: 3 });
  beat();
  await c.waitFor('system', (m) => m.state.extensionOnline);
  c.inbox.length = 0;
  await vi.advanceTimersByTimeAsync(45_000);
  await c.waitFor('alert', (m) => m.alert.title === 'Extension Tampered');
  await c.waitFor('system', (m) => !m.state.extensionOnline);
  c.inbox.length = 0;
  beat();
  await c.waitFor('system', (m) => m.state.extensionOnline);
  await c.waitFor('alert', (m) => m.alert.title === 'Extension back online');
});

test('a heartbeat from a dashboard does not count for the extension', async () => {
  await start();
  const dash = await connect('dashboard');
  dash.send({ type: 'heartbeat', at: new Date().toISOString(), policyVersion: 1, dnrRuleCount: 0 });
  dash.send({ type: 'alert', alert });
  await dash.waitFor('alert');
  expect(((await (await http('/api/system/state')).json()) as { extensionOnline: boolean }).extensionOnline).toBe(false);
});
