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

const verdict = (v: object) => JSON.stringify({ risky: false, spans: [], safeRewrite: '', ...v });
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
  const db = openDb(':memory:');
  seed(db, { pin: '1234' });
  app = buildServer({ db, sandboxDir: 'unused' });
  await app.ready();
  const post = (payload: unknown) => app!.inject({ method: 'POST', url: '/api/ai/caption', payload: payload as object });
  return { db, post, bodies };
}

test('needs no PIN token; sends the caption with the caption schema and max_tokens 300', async () => {
  const t = await setup((res) => completion(res, verdict({ safeRewrite: 'New haircut who dis' })));
  const r = await t.post({ text: 'New haircut who dis' });
  expect(r.statusCode).toBe(200);
  expect(t.bodies[0].messages[1].content).toBe('<caption>\nNew haircut who dis\n</caption>');
  expect(t.bodies[0].max_tokens).toBe(300);
  expect(t.bodies[0].response_format.json_schema.name).toBe('caption');
  expect(r.json()).toMatchObject({ risky: false, spans: [], safeRewrite: 'New haircut who dis', piiKinds: [] });
  expect(typeof r.json().ms).toBe('number');
});

test('model spans are kept only if they occur in the caption, in the caption\'s casing; regex hits are always added, in text order', async () => {
  const text = 'Home alone till 9 at Flat 4B, call 9876543210';
  const t = await setup((res) => completion(res, verdict({ risky: true, spans: ['home alone till 9', 'my school DPS', 'Flat 4B'], safeRewrite: 'Chilling at home' })));
  const r = await t.post({ text });
  expect(r.json().spans).toEqual(['Home alone till 9', 'Flat 4B', '9876543210']);
  expect(r.json().piiKinds).toEqual(['address', 'phone']);
  expect(r.json().risky).toBe(true);
});

test('the regexes make a caption risky even when the model says it is safe', async () => {
  const t = await setup((res) => completion(res, verdict({ risky: false, spans: [], safeRewrite: 'mail me at riya@school.in' })));
  const r = await t.post({ text: 'mail me at riya@school.in' });
  expect(r.json()).toMatchObject({ risky: true, spans: ['riya@school.in'], piiKinds: ['email'] });
  expect(r.json().safeRewrite).toBe('mail me at [email removed]'); // the model kept the email: it is masked
});

test('a rewrite that still contains a risky span has it removed', async () => {
  const t = await setup((res) => completion(res, verdict({ risky: true, spans: ['Green Park'], safeRewrite: 'at Green Park now' })));
  const r = await t.post({ text: 'at Green Park now' });
  expect(r.json().safeRewrite).not.toMatch(/green park/i);
});

test('a rewrite that paraphrases a span but keeps a number from it (7C) falls back to the caption with every span removed', async () => {
  const t = await setup((res) => completion(res, verdict({
    risky: true, spans: ['Class 7C at DPS Vasant Kunj'], safeRewrite: 'Class 7C at a school in Vasant Kunj, come say hi 😄',
  })));
  const r = await t.post({ text: 'Class 7C at DPS Vasant Kunj, come say hi 😄' });
  expect(r.json().safeRewrite).toBe('[removed], come say hi 😄');
});
test('a rewrite that keeps a whole span has only that span removed; the rest of the model\'s rewrite is kept', async () => {
  const t = await setup((res) => completion(res, verdict({
    risky: true, spans: ['At Select City Walk right now', 'mom picks me up at 6 from gate 3'],
    safeRewrite: 'At the mall right now, mom picks me up at 6 from gate 3 😊',
  })));
  const r = await t.post({ text: 'At Select City Walk right now, mom picks me up at 6 from gate 3' });
  expect(r.json().safeRewrite).toBe('At the mall right now, [removed] 😊');
});
test('a paraphrase that drops every number from the spans is kept as the model wrote it', async () => {
  const t = await setup((res) => completion(res, verdict({ risky: true, spans: ['Flat 4B'], safeRewrite: 'Chilling at home lol' })));
  expect((await t.post({ text: 'Chilling at Flat 4B lol' })).json().safeRewrite).toBe('Chilling at home lol');
});
test('an empty rewrite on a risky caption falls back to the masked caption', async () => {
  const t = await setup((res) => completion(res, verdict({ risky: true, spans: [], safeRewrite: '  ' })));
  const r = await t.post({ text: 'Roll No 23 here' });
  expect(r.json().safeRewrite).toBe('[ID removed] here');
});

test('not risky → the rewrite is the caption unchanged, whatever the model wrote', async () => {
  const t = await setup((res) => completion(res, verdict({ risky: false, spans: [], safeRewrite: 'something else entirely' })));
  const r = await t.post({ text: 'Best day at the beach 🌊' });
  expect(r.json()).toMatchObject({ risky: false, spans: [], safeRewrite: 'Best day at the beach 🌊' });
});

test('model down → 503 Local AI Engine Offline; garbage → 502 invalid', async () => {
  const down = await setup((res) => completion(res, 'x'), 'http://127.0.0.1:9/v1');
  expect((await down.post({ text: 'hi' })).json()).toEqual({ error: 'Local AI Engine Offline' });
  await app?.close(); app = undefined;
  const bad = await setup((res) => completion(res, '{"risky":"maybe"}'));
  const r = await bad.post({ text: 'hi' });
  expect(r.statusCode).toBe(502);
  expect(r.json()).toEqual({ error: 'invalid' });
});

test('bad input → 400; nothing is stored (no alert, no ledger entry, no log of the text)', async () => {
  const log = vi.spyOn(console, 'log');
  const t = await setup((res) => completion(res, verdict({ risky: true, spans: ['Flat 4B'], safeRewrite: 'home' })));
  expect((await t.post({ text: '' })).statusCode).toBe(400);
  expect((await t.post({ text: 'x'.repeat(1001) })).statusCode).toBe(400);
  expect((await t.post({ text: 'secret Flat 4B caption' })).statusCode).toBe(200);
  const count = (table: string) => (t.db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n;
  expect(count('alerts')).toBe(0);
  const ledger = t.db.prepare('SELECT summary FROM ledger').all() as Array<{ summary: string }>;
  expect(ledger.some((e) => /flat 4b|secret/i.test(e.summary))).toBe(false);
  expect(log.mock.calls.flat().join(' ')).not.toMatch(/Flat 4B|secret/);
});
