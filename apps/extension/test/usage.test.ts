import { beforeEach, expect, test, vi } from 'vitest';
import { PRESETS, type PolicyConfig } from '@shieldarc/shared';
import { installChrome } from './chromeMock';

beforeEach(() => { installChrome(); vi.resetModules(); });
const kid = (extra: Partial<PolicyConfig> = {}): PolicyConfig =>
  ({ ...structuredClone(PRESETS.kid), version: 1, updatedAt: 't', ...extra }) as PolicyConfig;
const ctx = (p = kid(), judge = false) => ({ policy: p, judge, applyPolicy: vi.fn(async () => 0), send: vi.fn(async () => true) });
const t = (h: number, m: number, s = 0, d = 16) => new Date(2026, 11, d, h, m, s);
const load = () => import('../src/sw/usage');

test('usage persists across SW restart', async () => {
  let u = await load();
  await u.tick({ host: 'www.instagram.com', visible: true }, t(12, 0, 0), ctx());
  vi.resetModules();
  u = await load();
  const r = await u.tick({ host: 'instagram.com', visible: true }, t(12, 0, 5), ctx());
  expect(r.used).toBe(10);
});

test('usage resets at local midnight', async () => {
  const u = await load();
  await u.tick({ host: 'instagram.com', visible: true }, t(23, 59, 55), ctx());
  const r = await u.tick({ host: 'instagram.com', visible: true }, t(0, 0, 5, 17), ctx());
  expect(r.used).toBe(5);
  const { usage } = await chrome.storage.local.get('usage');
  expect(Object.keys(usage as object)).toEqual(['2026-12-17']); // old days are dropped
});

test('crossing limit triggers applyPolicy exactly once', async () => {
  const u = await load();
  const c = ctx(kid(), true); // judge: 30 s limit
  const results = [];
  for (let i = 0; i < 9; i++) results.push(await u.tick({ host: 'instagram.com', visible: true }, t(12, 0, i * 5), c));
  expect(c.applyPolicy).toHaveBeenCalledTimes(1);
  expect(results[5]!.timeUp).toBe(true); // 6 ticks × 5 s = 30 s
  expect(results[4]!.timeUp).toBe(false);
  expect(results[4]!.remaining).toBe(5);
});

test('ticks from a hidden tab are ignored', async () => {
  const u = await load();
  const r = await u.tick({ host: 'instagram.com', visible: false }, t(12, 0), ctx());
  expect(r.counted).toBe(false);
  expect(r.used).toBe(0);
});

test('two visible tabs within the same 5 s count once', async () => {
  const u = await load();
  await u.tick({ host: 'instagram.com', visible: true }, t(12, 0, 0), ctx());
  const r = await u.tick({ host: 'm.instagram.com', visible: true }, t(12, 0, 1), ctx());
  expect(r.counted).toBe(false);
  expect(r.used).toBe(5);
});

test('untimed hosts are ignored; usage message carries the running total', async () => {
  const u = await load();
  const c = ctx();
  expect((await u.tick({ host: 'example.com', visible: true }, t(12, 0), c)).counted).toBe(false);
  await u.tick({ host: 'instagram.com', visible: true }, t(12, 0, 0), c);
  await u.tick({ host: 'instagram.com', visible: true }, t(12, 0, 5), c);
  expect(c.send).toHaveBeenLastCalledWith({ type: 'usage', domain: 'instagram.com', dateKey: '2026-12-16', seconds: 10 });
});

test('a grant extends the remaining time', async () => {
  const u = await load();
  const c = ctx(kid({ grants: [{ domain: 'instagram.com', extraMin: 10, dateKey: '2026-12-16', expiresAt: '2026-12-16T23:59:00.000Z' }] }));
  const r = await u.status('instagram.com', t(12, 0), c);
  expect(r.remaining).toBe(40 * 60);
});

test('resetLocal clears usage and the alert queue', async () => {
  const u = await load();
  await chrome.storage.local.set({ usage: { '2026-12-16': { 'instagram.com': 99 } }, alertQueue: [{}] });
  await u.resetLocal();
  expect(await chrome.storage.local.get(['usage', 'alertQueue'])).toEqual({});
});

test('timerMatches builds content-script patterns for every timed domain', async () => {
  const u = await load();
  expect(u.timerMatches(kid())).toEqual(['*://instagram.com/*', '*://*.instagram.com/*']);
});
