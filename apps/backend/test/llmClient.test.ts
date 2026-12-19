import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, expect, test, vi } from 'vitest';
import { z } from 'zod';
import { openDb } from '../src/db';

// The module reads LLM_BASE_URL / LLM_MODEL once at load, so every test loads a fresh copy
// pointed at its own stub server. No real Ollama is involved.
const Answer = z.object({ answer: z.string() });
const MODEL = 'stub-model:1b';
const good = JSON.stringify({ answer: 'hi' });

interface Seen { url: string; body: any }
let servers: Server[] = [];
afterEach(async () => {
  for (const s of servers) { s.closeAllConnections(); s.close(); }
  servers = [];
  delete process.env.LLM_BASE_URL;
  delete process.env.LLM_MODEL;
  vi.restoreAllMocks();
  vi.resetModules();
  (await import('../src/egress')).resetEgressForTests();
});

const completion = (res: ServerResponse, content: string) => {
  res.setHeader('content-type', 'application/json');
  res.end(JSON.stringify({ choices: [{ message: { content } }] }));
};

/** Starts a stub model server and loads a fresh client pointed at it. */
async function setup(reply: (res: ServerResponse, n: number, seen: Seen[]) => void, baseUrl?: (port: number) => string) {
  const seen: Seen[] = [];
  const server = createServer((req: IncomingMessage, res) => {
    let raw = '';
    req.on('data', (c) => (raw += c));
    req.on('end', () => {
      seen.push({ url: req.url ?? '', body: raw ? JSON.parse(raw) : null });
      reply(res, seen.length, seen);
    });
  });
  servers.push(server);
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const port = (server.address() as AddressInfo).port;
  process.env.LLM_BASE_URL = baseUrl ? baseUrl(port) : `http://127.0.0.1:${port}/v1`;
  process.env.LLM_MODEL = MODEL;
  vi.resetModules();
  const client = await import('../src/llm/client');
  const system = await import('../src/system');
  const egress = await import('../src/egress');
  system.initSystem(openDb(':memory:'));
  const call = (extra: Record<string, unknown> = {}) => client.chatJson({
    system: 'sys', user: 'usr', schema: client.toOllamaSchema(Answer), schemaName: 'answer', zod: Answer, ...extra,
  });
  return { client, system, egress, seen, call, server, port };
}

test('valid response → ok with the parsed value and a measured ms', async () => {
  const t = await setup((res) => completion(res, good));
  const r = await t.call();
  expect(r).toMatchObject({ ok: true, value: { answer: 'hi' } });
  expect(Number.isInteger(r.ms)).toBe(true);
  expect(t.seen[0]!.url).toBe('/v1/chat/completions');
});

test('the $schema key is stripped from the schema sent to Ollama', async () => {
  const t = await setup((res) => completion(res, good));
  expect(z.toJSONSchema(Answer)).toHaveProperty('$schema'); // the premise
  expect(t.client.toOllamaSchema(Answer)).not.toHaveProperty('$schema');
  await t.call();
  expect(JSON.stringify(t.seen[0]!.body)).not.toContain('$schema');
});

test('the request body carries response_format.json_schema.{name,schema}, temperature 0 and LLM_MODEL', async () => {
  const t = await setup((res) => completion(res, good));
  await t.call();
  const body = t.seen[0]!.body;
  expect(body.response_format).toEqual({ type: 'json_schema', json_schema: { name: 'answer', schema: t.client.toOllamaSchema(Answer) } });
  expect(body.response_format.json_schema.schema.properties.answer).toBeDefined();
  expect(body.temperature).toBe(0);
  expect(body.model).toBe(MODEL);
  expect(body.messages).toEqual([{ role: 'system', content: 'sys' }, { role: 'user', content: 'usr' }]);
});

test('max_tokens is absent by default and present when maxTokens is set', async () => {
  const t = await setup((res) => completion(res, good));
  await t.call();
  await t.call({ maxTokens: 200 });
  expect(t.seen[0]!.body).not.toHaveProperty('max_tokens');
  expect(t.seen[1]!.body.max_tokens).toBe(200);
});

test('server down → offline, and it does not throw', async () => {
  const t = await setup((res) => completion(res, good));
  await new Promise((r) => t.server.close(r));
  const r = await t.call();
  expect(r).toMatchObject({ ok: false, error: 'offline' });
});

test('a 404 "model not found" → offline, without a retry', async () => {
  const t = await setup((res) => { res.statusCode = 404; res.end('{"error":{"message":"model not found"}}'); });
  expect(await t.call()).toMatchObject({ ok: false, error: 'offline' });
  expect(t.seen).toHaveLength(1);
});

test('slow → timeout; the default deadline is 8000 ms', async () => {
  const t = await setup((res) => { setTimeout(() => completion(res, good), 2000); });
  expect(t.client.DEFAULT_TIMEOUT_MS).toBe(8000);
  const r = await t.call({ timeoutMs: 200 });
  expect(r).toMatchObject({ ok: false, error: 'timeout' });
  expect(r.ms).toBeLessThan(1500);
});

test('bad JSON twice → invalid (one retry, not more)', async () => {
  const t = await setup((res) => completion(res, 'not json'));
  expect(await t.call()).toMatchObject({ ok: false, error: 'invalid' });
  expect(t.seen).toHaveLength(2);
});

test('JSON that fails the zod schema is invalid too', async () => {
  const t = await setup((res) => completion(res, '{"answer":5}'));
  expect(await t.call()).toMatchObject({ ok: false, error: 'invalid' });
});

test('bad JSON once, then valid → ok (the retry works)', async () => {
  const t = await setup((res, n) => completion(res, n === 1 ? '{broken' : good));
  expect(await t.call()).toMatchObject({ ok: true, value: { answer: 'hi' } });
  expect(t.seen).toHaveLength(2);
});

test('one deadline covers the retry: two slow bad answers end as timeout within the budget', async () => {
  const t = await setup((res) => { setTimeout(() => completion(res, 'bad'), 150); });
  const r = await t.call({ timeoutMs: 200 });
  expect(r).toMatchObject({ ok: false, error: 'timeout' });
  expect(r.ms).toBeLessThan(600);
});

test('a non-loopback LLM_BASE_URL is refused: offline, and nothing is sent', async () => {
  const err = vi.spyOn(console, 'error').mockImplementation(() => {});
  const t = await setup((res) => completion(res, good), () => 'http://example.com/v1');
  const fetchSpy = vi.spyOn(globalThis, 'fetch');
  expect(await t.call()).toMatchObject({ ok: false, error: 'offline' });
  expect(await t.client.warmUp()).toBe(-1);
  expect(fetchSpy).not.toHaveBeenCalled();
  expect(err).toHaveBeenCalled();
  expect(t.seen).toHaveLength(0);
});

test('loopback hosts are recognised, others are not', async () => {
  const { isLoopbackUrl } = await import('../src/llm/config');
  for (const u of ['http://127.0.0.1:11434/v1', 'http://localhost:11434/v1', 'http://[::1]:11434/v1']) expect(isLoopbackUrl(u), u).toBe(true);
  for (const u of ['http://example.com/v1', 'http://127.0.0.1.evil.com/v1', 'http://localhost.evil.com/v1', 'nonsense']) expect(isLoopbackUrl(u), u).toBe(false);
});

test('a call does not change the egress count (loopback is not egress)', async () => {
  const t = await setup((res) => completion(res, good));
  t.egress.installEgressCounter();
  await t.call();
  expect(t.egress.getEgressCount()).toBe(0);
});

test('warmUp: a 1-token plain call; aiEngineOnline true with the stub up, false with it down', async () => {
  const t = await setup((res) => completion(res, 'ok'));
  const ms = await t.client.warmUp();
  expect(ms).toBeGreaterThanOrEqual(0);
  expect(t.system.getState().aiEngineOnline).toBe(true);
  expect(t.seen[0]!.body.max_tokens).toBe(1);
  expect(t.seen[0]!.body).not.toHaveProperty('response_format');
  await new Promise((r) => t.server.close(r));
  expect(await t.client.warmUp()).toBe(-1);
  expect(t.system.getState().aiEngineOnline).toBe(false);
});

test('logs the schema name, result and ms, never the prompt or the answer', async () => {
  const lines: string[] = [];
  for (const m of ['log', 'info', 'warn', 'error'] as const) vi.spyOn(console, m).mockImplementation((...a) => { lines.push(a.join(' ')); });
  const t = await setup((res) => completion(res, '{"answer":"SECRET-ANSWER"}'));
  await t.call({ user: 'SECRET-PROMPT self-harm words' });
  await t.call({ user: 'SECRET-PROMPT' , zod: z.object({ nope: z.string() }) });
  const out = lines.join('\n');
  expect(out).toMatch(/answer/);
  expect(out).toMatch(/ok/);
  expect(out).toMatch(/invalid/);
  expect(out).not.toMatch(/SECRET/);
  expect(out).not.toMatch(/self-harm/);
});
