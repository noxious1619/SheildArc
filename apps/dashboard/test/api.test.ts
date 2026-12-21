import { clonePreset, emptyArcadeSnapshot, type PolicyConfig } from '@shieldarc/shared';
import { expect, test, vi } from 'vitest';
import { createApi } from '../lib/api';

const kid: PolicyConfig = { version: 3, updatedAt: '2026-12-16T00:00:00.000Z', ...clonePreset('kid') };
const BASE = 'http://127.0.0.1:4000';

interface Call { url: string; method: string; headers: Record<string, string>; body?: unknown }
/** A fake `fetch` that records each call and answers from a queue (or a function). */
function fake(...answers: Array<{ status?: number; body?: unknown } | Error>) {
  const calls: Call[] = [];
  const queue = [...answers];
  const fetchFn = (async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({
      url: String(input), method: init?.method ?? 'GET',
      headers: Object.fromEntries(Object.entries((init?.headers ?? {}) as Record<string, string>).map(([k, v]) => [k.toLowerCase(), v])),
      body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
    });
    const a = queue.length > 1 ? queue.shift()! : queue[0]!;
    if (a instanceof Error) throw a;
    return new Response(JSON.stringify(a.body ?? null), { status: a.status ?? 200, headers: { 'content-type': 'application/json' } });
  }) as typeof fetch;
  return { fetchFn, calls };
}
const make = (...answers: Parameters<typeof fake>) => {
  const f = fake(...answers);
  const onUnauthorized = vi.fn();
  return { api: createApi({ baseUrl: BASE, fetch: f.fetchFn, onUnauthorized }), onUnauthorized, calls: f.calls };
};

test('patchPolicy sends a bearer token, the JSON body and PATCH', async () => {
  const t = make({ body: { ...kid, version: 4, shortsHider: false } });
  const r = await t.api.patchPolicy({ shortsHider: false }, 'tok123');
  expect(r).toMatchObject({ ok: true, data: { version: 4, shortsHider: false } });
  expect(t.calls[0]).toMatchObject({ url: `${BASE}/api/policy`, method: 'PATCH', headers: { authorization: 'Bearer tok123', 'content-type': 'application/json' }, body: { shortsHider: false } });
});

test('a 401 on a protected route triggers onUnauthorized and comes back as a value', async () => {
  const t = make({ status: 401, body: { error: 'sign in with the parent PIN' } });
  const r = await t.api.patchPolicy({ shortsHider: false }, 'stale');
  expect(r).toEqual({ ok: false, status: 401, error: 'sign in with the parent PIN' });
  expect(t.onUnauthorized).toHaveBeenCalledTimes(1);
});

test('no token (or an expired one, which the token store turns into null) → nothing is sent, onUnauthorized fires', async () => {
  const t = make({ body: kid });
  for (const token of [null, '']) expect(await t.api.applyPreset('teen', token)).toMatchObject({ ok: false, status: 401 });
  expect(t.calls).toHaveLength(0);
  expect(t.onUnauthorized).toHaveBeenCalledTimes(2);
});

test('pinLogin maps 200, 401 {attemptsLeft} and 429 {lockedUntil}; a wrong PIN is not "unauthorized"', async () => {
  const ok = make({ body: { token: 't', expiresAt: '2026-12-16T01:00:00.000Z' } });
  expect(await ok.api.pinLogin('1234')).toEqual({ ok: true, token: 't', expiresAt: '2026-12-16T01:00:00.000Z' });
  expect(ok.calls[0]).toMatchObject({ method: 'POST', url: `${BASE}/api/auth/pin`, body: { pin: '1234' } });
  const bad = make({ status: 401, body: { attemptsLeft: 2 } });
  expect(await bad.api.pinLogin('0000')).toEqual({ ok: false, status: 401, attemptsLeft: 2 });
  expect(bad.onUnauthorized).not.toHaveBeenCalled();
  const locked = make({ status: 429, body: { lockedUntil: '2026-12-16T00:05:00.000Z' } });
  expect(await locked.api.pinLogin('0000')).toEqual({ ok: false, status: 429, lockedUntil: '2026-12-16T00:05:00.000Z' });
  const bad400 = make({ status: 400, body: { error: 'invalid input' } });
  expect(await bad400.api.pinLogin('12')).toMatchObject({ ok: false, status: 400 });
});

test('ruleBar returns { error: "Local AI Engine Offline" } on 503, and the proposal on 200', async () => {
  const off = make({ status: 503, body: { error: 'Local AI Engine Offline' } });
  expect(await off.api.ruleBar('block reddit', 'tok')).toEqual({ ok: false, status: 503, error: 'Local AI Engine Offline' });
  expect(off.onUnauthorized).not.toHaveBeenCalled();
  expect(off.calls[0]).toMatchObject({ method: 'POST', url: `${BASE}/api/ai/rule-bar`, headers: { authorization: 'Bearer tok' }, body: { text: 'block reddit' } });
  for (const [status, error] of [[504, 'timeout'], [502, 'invalid']] as const) {
    expect(await make({ status, body: { error } }).api.ruleBar('x', 'tok')).toEqual({ ok: false, status, error });
  }
  const ok = make({ body: { patch: { shortsHider: false }, summary: ['YouTube Shorts shown'], unsupported: [], warnings: [], ms: 1200 } });
  expect(await ok.api.ruleBar('show shorts', 'tok')).toMatchObject({ ok: true, data: { patch: { shortsHider: false }, ms: 1200 } });
});

test('a network failure comes back as { ok: false, status: 0, error: "offline" } and never throws', async () => {
  const t = make(new TypeError('fetch failed'));
  expect(await t.api.getPolicy()).toEqual({ ok: false, status: 0, error: 'offline' });
  expect(t.onUnauthorized).not.toHaveBeenCalled();
});

test('a response that does not match the shared schema is an error, not data', async () => {
  const t = make({ body: { version: 'one' } });
  expect(await t.api.getPolicy()).toMatchObject({ ok: false, error: 'unexpected response' });
});

test('read routes: policy, state, alerts filter, permissions status, usage dateKey, ledger', async () => {
  const state = { judgeDemoMode: false, devMode: false, gracefulPauseUntil: null, extensionOnline: false, aiEngineOnline: true, policyLocked: false, egressCount: 0 };
  const t = make({ body: kid }, { body: state }, { body: [] }, { body: [] }, { body: [{ domain: 'instagram.com', seconds: 120 }] }, { body: [] }, { body: { ok: true, count: 0 } });
  await t.api.getPolicy();
  expect(await t.api.getState()).toMatchObject({ ok: true, data: { aiEngineOnline: true } });
  await t.api.listAlerts({ severity: 'critical', source: 'tamper', q: 'chrome app', limit: 50 });
  await t.api.listPermissions('pending');
  expect(await t.api.getUsage('2026-12-16')).toEqual({ ok: true, data: [{ domain: 'instagram.com', seconds: 120 }] });
  await t.api.getLedger();
  expect(await t.api.verifyLedger()).toEqual({ ok: true, data: { ok: true, count: 0 } });
  expect(t.calls.map((c) => c.url)).toEqual([
    `${BASE}/api/policy`, `${BASE}/api/system/state`,
    `${BASE}/api/alerts?severity=critical&source=tamper&q=chrome+app&limit=50`,
    `${BASE}/api/permissions?status=pending`, `${BASE}/api/usage?dateKey=2026-12-16`,
    `${BASE}/api/ledger`, `${BASE}/api/ledger/verify`,
  ]);
  expect(t.calls.every((c) => c.headers.authorization === undefined)).toBe(true);
  expect(t.api.exportLedgerUrl()).toBe(`${BASE}/api/ledger/export`);
});

test('protected routes: right method, path and body, with the token', async () => {
  const state = { judgeDemoMode: true, devMode: false, gracefulPauseUntil: null, extensionOnline: false, aiEngineOnline: false, policyLocked: false, egressCount: 0 };
  const req = { id: 'r1', at: '2026-12-16T00:00:00.000Z', domain: 'instagram.com', reason: 'homework', status: 'approved' };
  const t = make({ body: kid }, { body: req }, { body: state }, { body: state }, { body: state }, { body: { ms: 7 } });
  await t.api.applyPreset('teen', 'tok');
  await t.api.decidePermission('r1', true, 10, 'tok');
  await t.api.setGracefulPause(5, 'unlock', 'tok');
  await t.api.setDevMode(true, 'tok');
  await t.api.setJudgeDemo(true, 'tok');
  expect(await t.api.resetDemo('tok')).toEqual({ ok: true, data: { ms: 7 } });
  expect(t.calls.map((c) => [c.method, c.url.replace(BASE, ''), c.body])).toEqual([
    ['POST', '/api/policy/preset', { preset: 'teen' }],
    ['POST', '/api/permissions/r1/decision', { approved: true, extraMin: 10 }],
    ['POST', '/api/system/graceful-pause', { minutes: 5, reason: 'unlock' }],
    ['POST', '/api/system/dev-mode', { enabled: true }],
    ['POST', '/api/system/judge-demo', { enabled: true }],
    ['POST', '/api/system/reset-demo', {}],
  ]);
  expect(t.calls.every((c) => c.headers.authorization === 'Bearer tok')).toBe(true);
});

test('askPermission (POST /api/permissions) needs no token', async () => {
  const req = { id: 'r2', at: '2026-12-16T00:00:00.000Z', domain: 'instagram.com', reason: 'ten_mins', status: 'pending' };
  const t = make({ body: req });
  expect(await t.api.askPermission({ domain: 'instagram.com', reason: 'ten_mins' })).toMatchObject({ ok: true, data: { id: 'r2' } });
  expect(t.calls[0]!.headers.authorization).toBeUndefined();
});

test('grantTime posts the grant with the token and returns the new policy', async () => {
  const t = make({ body: { ...kid, version: 4 } });
  expect(await t.api.grantTime('instagram.com', 5, 'tok')).toMatchObject({ ok: true, data: { version: 4 } });
  expect(t.calls[0]).toMatchObject({ url: `${BASE}/api/policy/grant`, method: 'POST', headers: { authorization: 'Bearer tok' }, body: { domain: 'instagram.com', extraMin: 5 } });
});

test('the arcade calls hit the right URL and method and never send a token', async () => {
  const snap = emptyArcadeSnapshot('2026-12-20T00:00:00.000Z');
  const t = make({ body: snap }, { body: snap.profile }, { body: { snapshot: snap, report: {
    chatId: 'zap', outcome: 'trap-shut-down', smartChoices: 4, recognised: [], endAction: 'block', coinsEarned: 50, newBadges: [], bonusCoins: 0, trustStreak: 4, firstCompletion: true,
  }, duplicate: false } });
  expect(await t.api.getArcadeSnapshot()).toMatchObject({ ok: true, data: { trustTrap: { trustStreak: 0 } } });
  expect(await t.api.getArcadeProfile()).toMatchObject({ ok: true, data: { shieldCoins: 0 } });
  const body = { runId: 'run-12345678', chatId: 'zap' as const, attempts: [['verify'], ['block'], ['block'], ['block']] as ('verify' | 'block')[][] };
  expect(await t.api.postTrustTrapResult(body)).toMatchObject({ ok: true, data: { duplicate: false } });
  expect(t.calls.map((c) => [c.method, c.url])).toEqual([
    ['GET', `${BASE}/api/arcade/trust-trap`], ['GET', `${BASE}/api/arcade/profile`], ['POST', `${BASE}/api/arcade/trust-trap/result`],
  ]);
  expect(t.calls[2]!.body).toEqual(body);
  for (const c of t.calls) expect(c.headers.authorization).toBeUndefined();
  expect(t.onUnauthorized).not.toHaveBeenCalled();
});

test('an arcade call to a backend that hangs times out as offline, with an abort signal', async () => {
  vi.useFakeTimers();
  try {
    let signal: AbortSignal | undefined;
    const hang = (async (_u: RequestInfo | URL, init?: RequestInit) => {
      signal = init?.signal ?? undefined;
      return new Promise<Response>((_, reject) => signal?.addEventListener('abort', () => reject(signal!.reason)));
    }) as typeof fetch;
    const api = createApi({ baseUrl: BASE, fetch: hang, onUnauthorized: vi.fn() });
    const pending = api.postTrustTrapResult({ runId: 'run-12345678', chatId: 'zap', attempts: [['verify'], ['block'], ['block'], ['block']] });
    await vi.advanceTimersByTimeAsync(3000);
    expect(await pending).toEqual({ ok: false, status: 0, error: 'offline' });
    expect(signal).toBeInstanceOf(AbortSignal);
  } finally {
    vi.useRealTimers();
  }
});
