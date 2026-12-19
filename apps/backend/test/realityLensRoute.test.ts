import type { FastifyInstance } from 'fastify';
import { createServer, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, expect, test, vi } from 'vitest';
import { fetchablePort } from './fetchablePort';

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

const verdict = (findings: object[]) => JSON.stringify({ findings });
const f = (phrase: string, pattern = 'fake_urgency', explain = 'Pushes you to buy before you think.') => ({ phrase, pattern, explain });
const completion = (res: ServerResponse, content: string) => {
  res.setHeader('content-type', 'application/json');
  res.end(JSON.stringify({ choices: [{ message: { content } }] }));
};

async function setup(reply: (res: ServerResponse, n: number) => void, base?: string) {
  const bodies: any[] = [];
  const server = createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => (raw += c));
    req.on('end', () => { bodies.push(raw ? JSON.parse(raw) : null); reply(res, bodies.length); });
  });
  servers.push(server);
  const port = await fetchablePort();
  await new Promise<void>((r) => server.listen(port, '127.0.0.1', r));
  process.env.LLM_BASE_URL = base ?? `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`;
  vi.resetModules();
  const { openDb } = await import('../src/db');
  const { seed } = await import('../src/seed');
  const { buildServer } = await import('../src/server');
  const lens = await import('../src/ai/realityLens');
  const db = openDb(':memory:');
  seed(db, { pin: '1234' });
  app = buildServer({ db, sandboxDir: 'unused' });
  await app.ready();
  const post = (payload: unknown) => app!.inject({ method: 'POST', url: '/api/ai/reality-lens', payload: payload as object });
  return { db, post, bodies, lens };
}

/** Between two setups in one test (a function call, so TypeScript doesn't narrow `app` to undefined). */
const closeApp = async () => { await app?.close(); app = undefined; };

const PAGE = `Hurry! Only 2 left in stock. Offer ends in 04:59.
[x] Add Premium Protection for ₹499 (pre-selected)
Convenience fee ₹149 is added at payment.
No thanks, I don’t like saving money`;

test('needs no PIN token; sends the page text with the reality_lens schema, max_tokens 450', async () => {
  const t = await setup((res) => completion(res, verdict([f('Only 2 left in stock', 'fake_scarcity', 'Stock counters like this are often fake.')])));
  const r = await t.post({ text: PAGE });
  expect(r.statusCode).toBe(200);
  expect(t.bodies[0].messages[1].content).toBe(`<page_text>\n${PAGE}\n</page_text>`);
  expect(t.bodies[0].max_tokens).toBe(450);
  expect(t.bodies[0].response_format.json_schema.name).toBe('reality_lens');
  expect(r.json()).toMatchObject({ findings: [{ phrase: 'Only 2 left in stock', pattern: 'fake_scarcity', explain: 'Stock counters like this are often fake.' }] });
  expect(typeof r.json().ms).toBe('number');
});

test('plan test: findings not present in the text are filtered; the rest come back in page order and page wording', async () => {
  const t = await setup((res) => completion(res, verdict([
    f("no thanks, i don't like saving money", 'confirmshaming'),
    f('Free gift worth ₹999 with every order', 'fake_urgency'),
    f('convenience fee ₹149 is added at payment', 'hidden_cost'),
    f('Hurry!', 'fake_urgency'),
  ])));
  const r = await t.post({ text: PAGE });
  expect(r.json().findings.map((x: { phrase: string; pattern: string }) => [x.phrase, x.pattern])).toEqual([
    ['Hurry!', 'fake_urgency'],
    ['Convenience fee ₹149 is added at payment', 'hidden_cost'],
    ['No thanks, I don’t like saving money', 'confirmshaming'],
  ]);
});

test('an honest page → no findings', async () => {
  const t = await setup((res) => completion(res, verdict([])));
  const r = await t.post({ text: 'Order total ₹350 including delivery. Pay now or later.' });
  expect(r.json().findings).toEqual([]);
});

test('model down → 503 Local AI Engine Offline; garbage → 502 invalid; slow → 504 timeout', async () => {
  const down = await setup((res) => completion(res, 'x'), 'http://127.0.0.1:9/v1');
  expect((await down.post({ text: PAGE })).json()).toEqual({ error: 'Local AI Engine Offline' });
  await closeApp();
  const bad = await setup((res) => completion(res, '{"findings":[{"phrase":"Hurry!","pattern":"rude"}]}'));
  const r = await bad.post({ text: PAGE });
  expect([r.statusCode, r.json()]).toEqual([502, { error: 'invalid' }]);
  await closeApp();
  const slow = await setup((res) => { setTimeout(() => completion(res, verdict([])), 2000); });
  expect(await slow.lens.runRealityLens({ text: PAGE }, { timeoutMs: 200 })).toMatchObject({ status: 504, body: { error: 'timeout' } });
});

test('bad input → 400 and the model is never called', async () => {
  const t = await setup((res) => completion(res, verdict([])));
  for (const payload of [{}, { text: '' }, { text: '   \n' }, { text: 'x'.repeat(4001) }, { text: 42 }]) {
    expect((await t.post(payload)).statusCode, JSON.stringify(payload).slice(0, 30)).toBe(400);
  }
  expect(t.bodies).toHaveLength(0);
});

test('nothing is stored or logged: no alert, no ledger entry, no page text in the log', async () => {
  const log = vi.spyOn(console, 'log');
  const t = await setup((res) => completion(res, verdict([f('Hurry!')])));
  expect((await t.post({ text: 'PRIVATECANARY Hurry! checkout page' })).statusCode).toBe(200);
  const count = (table: string) => (t.db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n;
  expect(count('alerts')).toBe(0);
  expect((t.db.prepare('SELECT summary FROM ledger').all() as Array<{ summary: string }>).some((e) => /CANARY|Hurry/.test(e.summary))).toBe(false);
  expect(log.mock.calls.flat().join(' ')).not.toMatch(/CANARY|Hurry/);
});
