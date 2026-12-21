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
import { buildServer } from '../src/server';
import { resetTamperForTests } from '../src/tamper';
import { fetchablePort } from './fetchablePort';

let db: DatabaseSync;
let app: FastifyInstance;
let ws: WebSocket | undefined;

beforeEach(() => {
  clearTokens();
  resetTamperForTests();
  db = openDb(':memory:');
  seed(db, { pin: '1234' });
});
afterEach(async () => { ws?.terminate(); ws = undefined; await app.close(); db.close(); });

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function start(llm: NonNullable<Parameters<typeof buildServer>[0]['llm']>) {
  app = buildServer({ db, sandboxDir: 'unused', llm });
  await app.listen({ host: '127.0.0.1', port: await fetchablePort() });
  return `127.0.0.1:${(app.server.address() as AddressInfo).port}`;
}
const login = async (base: string) =>
  ((await (await fetch(`http://${base}/api/auth/pin`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"pin":"1234"}' })).json()) as { token: string }).token;

test('reset-demo does not wait for the warm-up; `system` is broadcast again when it settles', async () => {
  let release!: () => void;
  const gate = new Promise<void>((r) => { release = r; }); // stands in for a 3 s model load
  const warmUp = vi.fn(() => gate);
  const base = await start({ warmUp, startHealth: () => () => {} });
  await vi.waitFor(() => expect(warmUp).toHaveBeenCalledTimes(1)); // the startup warm-up, after listen
  release(); await sleep(20);
  warmUp.mockImplementation(() => new Promise<void>((r) => { release = r; }));

  ws = new WebSocket(`ws://${base}/ws`);
  const inbox: ServerMsg[] = [];
  ws.on('message', (d) => inbox.push(serverMsgSchema.parse(JSON.parse(String(d)))));
  await once(ws, 'open');
  ws.send(JSON.stringify({ type: 'hello', client: 'dashboard', policyVersion: 0 }));
  await vi.waitFor(() => expect(inbox.map((m) => m.type)).toEqual(['policy', 'system']));
  inbox.length = 0;

  const t0 = performance.now();
  const res = await fetch(`http://${base}/api/system/reset-demo`, { method: 'POST', headers: { authorization: `Bearer ${await login(base)}` } });
  const elapsed = performance.now() - t0;
  expect(res.status).toBe(200);
  expect(((await res.json()) as { ms: number }).ms).toBeLessThan(500);
  expect(elapsed).toBeLessThan(500);
  expect(warmUp).toHaveBeenCalledTimes(2); // started, still pending
  await vi.waitFor(() => expect(inbox.map((m) => m.type)).toEqual(['demoReset', 'policy', 'system', 'arcade']));

  release(); // the model finishes loading
  await vi.waitFor(() => expect(inbox.map((m) => m.type)).toEqual(['demoReset', 'policy', 'system', 'arcade', 'system']));
});

test('startup: the warm-up runs after listen, health starts, and both stop cleanly on close', async () => {
  const stop = vi.fn();
  const startHealth = vi.fn(() => stop);
  const warmUp = vi.fn(async () => 1);
  app = buildServer({ db, sandboxDir: 'unused', llm: { warmUp, startHealth } });
  await app.ready();
  expect(warmUp).not.toHaveBeenCalled(); // not before listen
  await app.listen({ host: '127.0.0.1', port: await fetchablePort() });
  await vi.waitFor(() => expect(warmUp).toHaveBeenCalledTimes(1));
  expect(startHealth).toHaveBeenCalledTimes(1);
  await app.close();
  expect(stop).toHaveBeenCalledTimes(1);
  app = buildServer({ db, sandboxDir: 'unused' }); // so afterEach has something to close
});

test('a warm-up that rejects cannot crash the server', async () => {
  const base = await start({ warmUp: async () => { throw new Error('boom'); }, startHealth: () => () => {} });
  const res = await fetch(`http://${base}/api/system/state`);
  expect(res.status).toBe(200);
});
