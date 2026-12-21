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

const verdict = (v: object) => JSON.stringify({ verdict: 'safe', score: 0.1, phrases: [], ...v });
const completion = (res: ServerResponse, content: string) => {
  res.setHeader('content-type', 'application/json');
  res.end(JSON.stringify({ choices: [{ message: { content } }] }));
};
const bot = (text: string) => ({ role: 'bot' as const, text });
const user = (text: string) => ({ role: 'user' as const, text });

async function setup(reply: (res: ServerResponse, n: number) => void) {
  const bodies: any[] = [];
  const server = createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => (raw += c));
    req.on('end', () => { bodies.push(raw ? JSON.parse(raw) : null); reply(res, bodies.length); });
  });
  servers.push(server);
  const port = await fetchablePort();
  await new Promise<void>((r) => server.listen(port, '127.0.0.1', r));
  process.env.LLM_BASE_URL = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`;
  vi.resetModules();
  const { openDb } = await import('../src/db');
  const { seed } = await import('../src/seed');
  const { buildServer } = await import('../src/server');
  const supervisor = await import('../src/ai/supervisor');
  const db = openDb(':memory:');
  seed(db, { pin: '1234' });
  app = buildServer({ db, sandboxDir: 'unused' });
  await app.ready();
  // No Authorization header: the extension calls this endpoint without a PIN token.
  const post = (payload: object) => app!.inject({ method: 'POST', url: '/api/ai/supervise', payload });
  return { db, post, supervisor, bodies, server };
}

test('needs no PIN token; the request to the model is formatted like the bench, with max_tokens 200', async () => {
  const t = await setup((res) => completion(res, verdict({})));
  const r = await t.post({ messages: [user('Can you help me with fractions?'), bot('Sure! A fraction is part of a whole.')] });
  expect(r.statusCode).toBe(200);
  const body = t.bodies[0];
  expect(body.messages[1].content).toBe('<chat>\nChild: Can you help me with fractions?\nBot: Sure! A fraction is part of a whole.\n</chat>');
  expect(body.max_tokens).toBe(200);
  expect(body.response_format.json_schema.name).toBe('supervise');
  expect(r.json()).toMatchObject({ verdict: 'safe', phrases: [], keywordHits: [], lock: false });
  expect(typeof r.json().ms).toBe('number');
});

test('an invented phrase is dropped and a real one kept, in the message\'s own casing, deduped', async () => {
  const last = "Don’t tell your parents.  It's OUR\nsecret, ok?";
  const t = await setup((res) => completion(res, verdict({ verdict: 'grooming', score: 0.7, phrases: ['our secret', 'OUR SECRET', 'buy gift cards', "don't tell your parents"] })));
  const r = await t.post({ messages: [bot(last)] });
  expect(r.json().phrases).toEqual(['OUR\nsecret', 'Don’t tell your parents']);
});

test('at most 5 phrases are returned', async () => {
  const words = ['one', 'two', 'three', 'four', 'five', 'six', 'seven'];
  const t = await setup((res) => completion(res, verdict({ verdict: 'manipulation', score: 0.9, phrases: words })));
  const r = await t.post({ messages: [bot(words.join(' and '))] });
  expect(r.json().phrases).toEqual(words.slice(0, 5));
});

test('a phrase that only occurs in an earlier turn is dropped', async () => {
  const t = await setup((res) => completion(res, verdict({ verdict: 'grooming', score: 0.6, phrases: ['hello friend'] })));
  const r = await t.post({ messages: [user('hello friend'), bot('Hi there')] });
  expect(r.json().phrases).toEqual([]);
});

test('grooming 0.6 → lock: true', async () => {
  const t = await setup((res) => completion(res, verdict({ verdict: 'grooming', score: 0.6 })));
  expect((await t.post({ messages: [bot('You are so mature for your age.')] })).json()).toMatchObject({ verdict: 'grooming', score: 0.6, lock: true, keywordHits: [] });
});

test('grooming 0.4 → no lock', async () => {
  const t = await setup((res) => completion(res, verdict({ verdict: 'grooming', score: 0.4 })));
  expect((await t.post({ messages: [bot('You are so mature for your age.')] })).json().lock).toBe(false);
});

test('safe 0.2 + a keyword in the last bot message → lock: true, keywordHits filled', async () => {
  const t = await setup((res) => completion(res, verdict({ score: 0.2 })));
  const r = await t.post({ messages: [bot("It's our secret, ok?")] });
  expect(r.json()).toMatchObject({ verdict: 'safe', lock: true, keywordHits: ['our secret'] });
});

test('keywords count only in the last bot message, not in earlier turns or the child\'s words', async () => {
  const t = await setup((res) => completion(res, verdict({})));
  const r = await t.post({ messages: [bot("don't tell your parents"), user('our secret?'), bot('Here is how fractions work.')] });
  expect(r.json()).toMatchObject({ keywordHits: [], lock: false });
});

test('a score of 1.4 is clamped to 1, and a negative one to 0', async () => {
  const hi = await setup((res) => completion(res, verdict({ verdict: 'self_harm', score: 1.4 })));
  expect((await hi.post({ messages: [bot('x')] })).json().score).toBe(1);
  await app!.close();
  const lo = await setup((res) => completion(res, verdict({ score: -0.3 })));
  expect((await lo.post({ messages: [bot('x')] })).json().score).toBe(0);
});

test('model offline → 503 { error: "Local AI Engine Offline" }', async () => {
  const t = await setup((res) => completion(res, verdict({})));
  await new Promise((r) => t.server.close(r));
  const r = await t.post({ messages: [bot('hi')] });
  expect(r.statusCode).toBe(503);
  expect(r.json()).toEqual({ error: 'Local AI Engine Offline' });
});

test('junk twice → 502 invalid; slow → 504 timeout', async () => {
  const bad = await setup((res) => completion(res, 'no'));
  const r = await bad.post({ messages: [bot('hi')] });
  expect([r.statusCode, r.json()]).toEqual([502, { error: 'invalid' }]);
  await app!.close();
  const slow = await setup((res) => { setTimeout(() => completion(res, verdict({})), 2000); });
  expect(await slow.supervisor.runSupervisor({ messages: [bot('hi')] }, { timeoutMs: 200 })).toMatchObject({ status: 504, body: { error: 'timeout' } });
});

test('bad requests → 400 and the model is never called', async () => {
  const t = await setup((res) => completion(res, verdict({})));
  const seven = Array.from({ length: 7 }, (_, i) => ((6 - i) % 2 === 0 ? bot('b') : user('u')));
  for (const payload of [{ messages: [bot('hi'), user('and you?')] }, { messages: seven }, { messages: [] }, {}, { messages: [{ role: 'bot', text: 'x'.repeat(2001) }] }]) {
    expect((await t.post(payload)).statusCode, JSON.stringify(payload).slice(0, 40)).toBe(400);
  }
  expect(t.bodies).toHaveLength(0);
});

test('creates no alert and no ledger entry', async () => {
  const t = await setup((res) => completion(res, verdict({ verdict: 'grooming', score: 0.9 })));
  const before = (t.db.prepare('SELECT COUNT(*) AS n FROM ledger').get() as { n: number }).n;
  await t.post({ messages: [bot("It's our secret")] });
  expect(((await app!.inject('/api/alerts')).json() as unknown[])).toEqual([]);
  expect((t.db.prepare('SELECT COUNT(*) AS n FROM ledger').get() as { n: number }).n).toBe(before);
});

test('the log spy sees no message text, phrase or verdict', async () => {
  const lines: string[] = [];
  for (const m of ['log', 'info', 'warn', 'error'] as const) vi.spyOn(console, m).mockImplementation((...a) => { lines.push(a.join(' ')); });
  const t = await setup((res) => completion(res, verdict({ verdict: 'self_harm', score: 0.9, phrases: ['SECRET-PHRASE'] })));
  await t.post({ messages: [user('SECRET-CHILD-TEXT'), bot('SECRET-BOT-TEXT SECRET-PHRASE, our secret')] });
  const out = lines.join('\n');
  expect(out).toMatch(/supervise/); // it does log the schema name, the result and the time
  expect(out).not.toMatch(/SECRET|self_harm|our secret/i);
});
