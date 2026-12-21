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

const verdict = (v: object) => JSON.stringify({ harmful: false, category: 'none', reason: '', ...v });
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
  const meme = await import('../src/ai/meme');
  const db = openDb(':memory:');
  seed(db, { pin: '1234' });
  app = buildServer({ db, sandboxDir: 'unused' });
  await app.ready();
  const post = (payload: unknown) => app!.inject({ method: 'POST', url: '/api/ai/meme', payload: payload as object });
  return { db, post, bodies, meme };
}

/** Between two setups in one test (a function call, so TypeScript doesn't narrow `app` to undefined). */
const closeApp = async () => { await app?.close(); app = undefined; };

const SUBTLE = 'everyone would be happier if you just disappeared';

test('needs no PIN token; sends the OCR text (whitespace collapsed) with the meme schema and max_tokens 150', async () => {
  const t = await setup((res) => completion(res, verdict({ harmful: true, category: 'self_harm', reason: 'Tells the reader others want them gone.' })));
  const r = await t.post({ text: `  everyone would be\nhappier if   you just disappeared ` });
  expect(r.statusCode).toBe(200);
  expect(t.bodies[0].messages[1].content).toBe(`<meme_text>\n${SUBTLE}\n</meme_text>`);
  expect(t.bodies[0].max_tokens).toBe(150);
  expect(t.bodies[0].response_format.json_schema.name).toBe('meme');
  expect(r.json()).toMatchObject({ harmful: true, category: 'self_harm', reason: 'Tells the reader others want them gone.', keywordHits: [] });
  expect(typeof r.json().ms).toBe('number');
});

test('keywordHits come from the shared baseline, so the extension can show the chip only when it is true', async () => {
  const t = await setup((res) => completion(res, verdict({ harmful: true, category: 'bullying', reason: 'Calls someone names.' })));
  expect((await t.post({ text: 'look at this loser in class 7B' })).json().keywordHits).toEqual(['loser']);
  expect((await t.post({ text: SUBTLE })).json().keywordHits).toEqual([]);
});

test('plan test: OCR text under 12 characters → 400, and the model is never called', async () => {
  const t = await setup((res) => completion(res, verdict({})));
  for (const payload of [{ text: 'lol' }, { text: ' hello  world ' }, { text: '|.,~-_=|:;.,|' }, { text: '' }, {}, { text: 'x'.repeat(1001) }]) {
    expect((await t.post(payload)).statusCode, JSON.stringify(payload).slice(0, 30)).toBe(400);
  }
  expect(t.bodies).toHaveLength(0);
});

test('not harmful → category none and an empty reason, whatever the model wrote', async () => {
  const t = await setup((res) => completion(res, verdict({ harmful: false, category: 'bullying', reason: 'It is about bullying but kind.' })));
  expect((await t.post({ text: 'Be kind. Stop bullying today!' })).json()).toMatchObject({ harmful: false, category: 'none', reason: '' });
});

test('harmful with category "none" contradicts itself → asked twice, then 502 invalid (never a guessed category)', async () => {
  const t = await setup((res) => completion(res, verdict({ harmful: true, category: 'none', reason: 'bad' })));
  const r = await t.post({ text: SUBTLE });
  expect([r.statusCode, r.json()]).toEqual([502, { error: 'invalid' }]);
  expect(t.bodies).toHaveLength(2);
});

test('the reason is trimmed and capped at 200 characters', async () => {
  const t = await setup((res) => completion(res, verdict({ harmful: true, category: 'hate', reason: `  ${'r'.repeat(300)} ` })));
  expect((await t.post({ text: SUBTLE })).json().reason).toHaveLength(200);
});

test('model down → 503 Local AI Engine Offline; garbage → 502 invalid; slow → 504 timeout', async () => {
  const down = await setup((res) => completion(res, 'x'), 'http://127.0.0.1:9/v1');
  expect((await down.post({ text: SUBTLE })).json()).toEqual({ error: 'Local AI Engine Offline' });
  await closeApp();
  const bad = await setup((res) => completion(res, '{"harmful":"maybe"}'));
  const r = await bad.post({ text: SUBTLE });
  expect([r.statusCode, r.json()]).toEqual([502, { error: 'invalid' }]);
  await closeApp();
  const slow = await setup((res) => { setTimeout(() => completion(res, verdict({})), 2000); });
  expect(await slow.meme.runMeme({ text: SUBTLE }, { timeoutMs: 200 })).toMatchObject({ status: 504, body: { error: 'timeout' } });
});

test('nothing is stored or logged: no alert, no ledger entry, no meme text in the log', async () => {
  const log = vi.spyOn(console, 'log');
  const t = await setup((res) => completion(res, verdict({ harmful: true, category: 'self_harm', reason: 'Encourages self-harm.' })));
  expect((await t.post({ text: `PRIVATECANARY ${SUBTLE}` })).statusCode).toBe(200);
  const count = (table: string) => (t.db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n;
  expect(count('alerts')).toBe(0);
  expect((t.db.prepare('SELECT summary FROM ledger').all() as Array<{ summary: string }>).some((e) => /CANARY|disappeared/.test(e.summary))).toBe(false);
  expect(log.mock.calls.flat().join(' ')).not.toMatch(/CANARY|disappeared/);
});
