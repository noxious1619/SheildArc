/**
 * The only code in the product that talks to the local model. It never throws, and it never logs a
 * prompt or an answer: the Supervisor is given chat text, and self-harm terms must not be stored or sent.
 */
import { z } from 'zod';
import { setAiEngineOnline } from '../system';
import { LLM_BASE_URL, LLM_MODEL, LLM_URL_ALLOWED } from './config';

export const DEFAULT_TIMEOUT_MS = 8000;
/** The first call after a cold start loads the model, which takes much longer than a normal call. */
const WARM_UP_TIMEOUT_MS = 60_000;

export type ChatResult<T> = { ok: true; value: T; ms: number } | { ok: false; error: 'offline' | 'timeout' | 'invalid'; ms: number };

/** `z.toJSONSchema` adds a `$schema` key that Ollama doesn't want. */
export function toOllamaSchema(schema: z.ZodType): object {
  const { $schema: _dropped, ...rest } = z.toJSONSchema(schema) as Record<string, unknown>;
  return rest;
}

type Attempt<T> = { kind: 'ok'; value: T } | { kind: 'offline' | 'timeout' | 'invalid' };

const isAbort = (e: unknown) => e instanceof Error && (e.name === 'TimeoutError' || e.name === 'AbortError');

async function attempt<T>(body: string, zod: z.ZodType<T>, signal: AbortSignal): Promise<Attempt<T>> {
  let content: unknown;
  try {
    const res = await fetch(`${LLM_BASE_URL}/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json' }, body, signal });
    if (!res.ok) return { kind: 'offline' }; // includes "model not found"
    content = ((await res.json()) as { choices?: Array<{ message?: { content?: unknown } }> }).choices?.[0]?.message?.content;
  } catch (e) {
    if (isAbort(e) || signal.aborted) return { kind: 'timeout' };
    // Connection refused. A body that isn't JSON at all means this isn't a working model server.
    return { kind: e instanceof SyntaxError ? 'invalid' : 'offline' };
  }
  if (typeof content !== 'string') return { kind: 'invalid' };
  try {
    const parsed = zod.safeParse(JSON.parse(content));
    return parsed.success ? { kind: 'ok', value: parsed.data } : { kind: 'invalid' };
  } catch {
    return { kind: 'invalid' };
  }
}

export async function chatJson<T>(opts: {
  system: string;
  user: string;
  schema: object;
  schemaName: string;
  zod: z.ZodType<T>;
  timeoutMs?: number;
  maxTokens?: number;
}): Promise<ChatResult<T>> {
  const start = performance.now();
  const done = (r: Attempt<T>): ChatResult<T> => {
    const ms = Math.round(performance.now() - start);
    console.log(`llm ${opts.schemaName} ${r.kind} ${ms}ms`); // the name, the result and the time: nothing else
    return r.kind === 'ok' ? { ok: true, value: r.value, ms } : { ok: false, error: r.kind, ms };
  };
  if (!LLM_URL_ALLOWED) return done({ kind: 'offline' });

  const body = JSON.stringify({
    model: LLM_MODEL,
    messages: [{ role: 'system', content: opts.system }, { role: 'user', content: opts.user }],
    temperature: 0,
    response_format: { type: 'json_schema', json_schema: { name: opts.schemaName, schema: opts.schema } },
    ...(opts.maxTokens !== undefined ? { max_tokens: opts.maxTokens } : {}),
  });
  // One deadline for the whole call, retry included: the parent never waits longer than this.
  const signal = AbortSignal.timeout(opts.timeoutMs ?? DEFAULT_TIMEOUT_MS);
  let r = await attempt(body, opts.zod, signal);
  if (r.kind === 'invalid') r = await attempt(body, opts.zod, signal);
  return done(r);
}

/** A 1-token call that loads the model. Sets `aiEngineOnline`; returns the time in ms, or -1. */
export async function warmUp(): Promise<number> {
  const start = performance.now();
  let ok = false;
  if (LLM_URL_ALLOWED) {
    try {
      const res = await fetch(`${LLM_BASE_URL}/chat/completions`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ model: LLM_MODEL, messages: [{ role: 'user', content: 'hi' }], temperature: 0, max_tokens: 1 }),
        signal: AbortSignal.timeout(WARM_UP_TIMEOUT_MS),
      });
      await res.arrayBuffer();
      ok = res.ok;
    } catch {
      ok = false;
    }
  }
  setAiEngineOnline(ok);
  const ms = Math.round(performance.now() - start);
  console.log(`llm warm-up ${ok ? 'ok' : 'offline'} ${ms}ms`);
  return ok ? ms : -1;
}
