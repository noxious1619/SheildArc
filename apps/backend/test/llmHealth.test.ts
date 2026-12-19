import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { openDb } from '../src/db';
import { startLlmHealth } from '../src/llm/health';
import { getState, initSystem } from '../src/system';

const MODEL = 'qwen2.5:7b'; // the default
let calls: string[];
let modelsReply: () => Response | Promise<Response>;
let chatReply: () => Response | Promise<Response>;
let stop: () => void;

const models = (...ids: string[]) => () => new Response(JSON.stringify({ data: ids.map((id) => ({ id })) }));
const flush = () => new Promise((r) => setImmediate(r));
const tick = async () => { await vi.advanceTimersByTimeAsync(15_000); await flush(); };

beforeEach(() => {
  delete process.env.LLM_BASE_URL;
  delete process.env.LLM_MODEL;
  initSystem(openDb(':memory:'));
  calls = [];
  modelsReply = models(MODEL);
  chatReply = () => new Response(JSON.stringify({ choices: [{ message: { content: 'ok' } }] }));
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = String(input);
    calls.push(url);
    if (url.endsWith('/chat/completions')) return chatReply();
    return modelsReply();
  });
});
afterEach(() => { stop?.(); vi.useRealTimers(); vi.restoreAllMocks(); });

test('onChange fires only when the value flips, and the check hits GET /v1/models', async () => {
  const onChange = vi.fn();
  stop = startLlmHealth({ onChange });
  await tick(); // offline → online
  expect(getState().aiEngineOnline).toBe(true);
  expect(onChange).toHaveBeenCalledTimes(1);
  await tick(); // still online
  expect(onChange).toHaveBeenCalledTimes(1);
  modelsReply = () => { throw new TypeError('fetch failed'); }; // Ollama killed
  await tick();
  expect(getState().aiEngineOnline).toBe(false);
  expect(onChange).toHaveBeenCalledTimes(2);
  await tick(); // still down
  expect(onChange).toHaveBeenCalledTimes(2);
  expect(calls.filter((u) => u.endsWith('/models')).every((u) => u === 'http://127.0.0.1:11434/v1/models')).toBe(true);
});

test('nothing happens before the first interval', async () => {
  const onChange = vi.fn();
  stop = startLlmHealth({ onChange });
  await vi.advanceTimersByTimeAsync(14_000);
  expect(calls).toHaveLength(0);
  expect(onChange).not.toHaveBeenCalled();
});

test('a model missing from /models counts as offline', async () => {
  const onChange = vi.fn();
  modelsReply = models('some-other-model');
  stop = startLlmHealth({ onChange });
  await tick();
  expect(getState().aiEngineOnline).toBe(false);
  expect(onChange).not.toHaveBeenCalled(); // false → false is not a flip
  modelsReply = models('some-other-model', MODEL);
  await tick();
  expect(getState().aiEngineOnline).toBe(true);
  modelsReply = models('some-other-model');
  await tick();
  expect(getState().aiEngineOnline).toBe(false);
  expect(onChange).toHaveBeenCalledTimes(2);
});

test('a non-200 from /models is offline', async () => {
  modelsReply = models(MODEL);
  stop = startLlmHealth({ onChange: () => {} });
  await tick();
  expect(getState().aiEngineOnline).toBe(true);
  modelsReply = () => new Response('nope', { status: 500 });
  await tick();
  expect(getState().aiEngineOnline).toBe(false);
});

test('coming back online starts a background warm-up, and going offline does not', async () => {
  stop = startLlmHealth({ onChange: () => {} });
  await tick();
  expect(calls.filter((u) => u.endsWith('/chat/completions'))).toHaveLength(1);
  modelsReply = () => { throw new TypeError('fetch failed'); };
  await tick();
  expect(calls.filter((u) => u.endsWith('/chat/completions'))).toHaveLength(1);
});

test('the check has a 2 s timeout, and the stop function stops the interval', async () => {
  const spy = vi.spyOn(AbortSignal, 'timeout');
  const onChange = vi.fn();
  stop = startLlmHealth({ onChange });
  await tick();
  expect(spy).toHaveBeenCalledWith(2000);
  stop();
  const before = calls.length;
  await tick();
  expect(calls).toHaveLength(before);
});

test('7.1 drill: after Ollama restarts it is online only once the model answers, not while it is still loading', async () => {
  const onChange = vi.fn();
  let loaded!: () => void;
  chatReply = () => new Promise<Response>((r) => { loaded = () => r(new Response(JSON.stringify({ choices: [] }))); });
  stop = startLlmHealth({ onChange });
  await tick(); // /models answers, the model starts loading (~9 s for 7b after a restart)
  expect(getState().aiEngineOnline).toBe(false);
  expect(onChange).not.toHaveBeenCalled();
  await tick(); // still loading: no second warm-up
  expect(calls.filter((u) => u.endsWith('/chat/completions'))).toHaveLength(1);
  expect(getState().aiEngineOnline).toBe(false);
  loaded();
  await flush(); await flush();
  expect(getState().aiEngineOnline).toBe(true);
  expect(onChange).toHaveBeenCalledTimes(1);
});

test('a model that fails to load stays offline, and the next check tries again', async () => {
  const onChange = vi.fn();
  chatReply = () => new Response('model failed to load', { status: 500 });
  stop = startLlmHealth({ onChange });
  await tick();
  expect(getState().aiEngineOnline).toBe(false);
  expect(onChange).not.toHaveBeenCalled();
  chatReply = () => new Response(JSON.stringify({ choices: [] }));
  await tick();
  expect(calls.filter((u) => u.endsWith('/chat/completions'))).toHaveLength(2);
  expect(getState().aiEngineOnline).toBe(true);
  expect(onChange).toHaveBeenCalledTimes(1);
});
