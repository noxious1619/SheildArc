import type { FastifyInstance } from 'fastify';
import { createServer, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, expect, test, vi } from 'vitest';
import { fetchablePort } from './fetchablePort';

// Fresh modules per test, pointed at a stub model server (the client reads LLM_BASE_URL once at load).
let servers: Server[] = [];
let app: FastifyInstance | undefined;
afterEach(async () => {
  await app?.close();
  app = undefined;
  for (const s of servers) { s.closeAllConnections(); s.close(); }
  servers = [];
  delete process.env.LLM_BASE_URL;
  vi.restoreAllMocks();
  vi.resetModules();
});

const actions = (...a: object[]) => JSON.stringify({ actions: a });
const completion = (res: ServerResponse, content: string) => {
  res.setHeader('content-type', 'application/json');
  res.end(JSON.stringify({ choices: [{ message: { content } }] }));
};

async function setup(reply: (res: ServerResponse, n: number) => void) {
  let calls = 0;
  const server = createServer((req, res) => { req.resume(); req.on('end', () => reply(res, ++calls)); });
  servers.push(server);
  const port = await fetchablePort();
  await new Promise<void>((r) => server.listen(port, '127.0.0.1', r));
  process.env.LLM_BASE_URL = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`;
  vi.resetModules();
  const { openDb } = await import('../src/db');
  const { seed } = await import('../src/seed');
  const { buildServer } = await import('../src/server');
  const { getPolicy } = await import('../src/policyStore');
  const ruleBar = await import('../src/ai/ruleBar');
  const db = openDb(':memory:');
  seed(db, { pin: '1234' });
  app = buildServer({ db, sandboxDir: 'unused' });
  await app.ready();
  const token = ((await app.inject({ method: 'POST', url: '/api/auth/pin', payload: { pin: '1234' } })).json() as { token: string }).token;
  const post = (payload: object, auth = true) => app!.inject({
    method: 'POST', url: '/api/ai/rule-bar', payload, headers: auth ? { authorization: `Bearer ${token}` } : {},
  });
  return { db, post, getPolicy, ruleBar, calls: () => calls, server };
}

test('no token → 401, and the model is never called', async () => {
  const t = await setup((res) => completion(res, actions()));
  expect((await t.post({ text: 'block reddit' }, false)).statusCode).toBe(401);
  expect(t.calls()).toBe(0);
});

test('valid actions → 200 with patch, summary and ms; the policy is NOT changed (never auto-applied)', async () => {
  const t = await setup((res) => completion(res, actions({ action: 'time_limit', site: 'instagram.com', minutes: 45, days: [0, 6] })));
  const before = t.getPolicy(t.db);
  const r = await t.post({ text: 'Give 45 minutes of Instagram on weekends only' });
  expect(r.statusCode).toBe(200);
  expect(r.json()).toMatchObject({
    // #12 review: the Kid preset's every-day 30 min stays on Mon–Fri, so the timers never overlap.
    patch: { timers: [{ domain: 'instagram.com', dailyLimitMin: 30, days: [1, 2, 3, 4, 5] }, { domain: 'instagram.com', dailyLimitMin: 45, days: [0, 6] }] },
    summary: ['Instagram limited to 45 min on Sat, Sun; 30 min stays on Mon, Tue, Wed, Thu, Fri'],
    unsupported: [], warnings: [],
  });
  expect(typeof r.json().ms).toBe('number');
  expect(t.getPolicy(t.db)).toEqual(before); // same version, same timers
  expect(before.version).toBe(1);
});

test('an invented domain comes back as unsupported, not as a patch', async () => {
  const t = await setup((res) => completion(res, actions({ action: 'block_site', site: 'gaming.com' })));
  const r = await t.post({ text: 'block gaming videos' });
  expect(r.statusCode).toBe(200);
  expect(r.json()).toMatchObject({ patch: {}, unsupported: ["Can't block 'gaming.com': only whole sites you name can be blocked"] });
});

test('model offline → 503 { error: "Local AI Engine Offline" }', async () => {
  const t = await setup((res) => completion(res, actions()));
  await new Promise((r) => t.server.close(r));
  const r = await t.post({ text: 'block reddit' });
  expect(r.statusCode).toBe(503);
  expect(r.json()).toEqual({ error: 'Local AI Engine Offline' });
});

test('model answers with junk twice → 502 { error: "invalid" }', async () => {
  const t = await setup((res) => completion(res, 'sorry, I cannot do that'));
  const r = await t.post({ text: 'block reddit' });
  expect(r.statusCode).toBe(502);
  expect(r.json()).toEqual({ error: 'invalid' });
  expect(t.calls()).toBe(2);
});

test('a slow model → 504 { error: "timeout" }', async () => {
  const t = await setup((res) => { setTimeout(() => completion(res, actions()), 2000); });
  const r = await t.ruleBar.runRuleBar(t.db, 'block reddit', { timeoutMs: 200 });
  expect(r).toMatchObject({ status: 504, body: { error: 'timeout' } });
});

test('empty, blank or 501-char text → 400; 500 chars is fine', async () => {
  const t = await setup((res) => completion(res, actions()));
  for (const text of ['', '   ', 'x'.repeat(501), undefined, 5]) expect((await t.post({ text })).statusCode, String(text)).toBe(400);
  expect(t.calls()).toBe(0);
  expect((await t.post({ text: 'x'.repeat(500) })).statusCode).toBe(200);
});

test("never logs the parent's text or the model's answer", async () => {
  const lines: string[] = [];
  for (const m of ['log', 'info', 'warn', 'error'] as const) vi.spyOn(console, m).mockImplementation((...a) => { lines.push(a.join(' ')); });
  const t = await setup((res) => completion(res, actions({ action: 'unsupported', note: 'SECRET-NOTE' })));
  await t.post({ text: 'SECRET-TEXT about my kid' });
  expect(lines.join('\n')).not.toMatch(/SECRET/);
});
