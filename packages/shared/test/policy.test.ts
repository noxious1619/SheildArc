import { expect, test } from 'vitest';
import { PRESETS, clonePreset, grantSchema, grantSeconds, policyConfigSchema, policyPatchSchema } from '../src/policy';

const full = (p: (typeof PRESETS)[keyof typeof PRESETS]) => ({ ...p, version: 1, updatedAt: 'x' });

test('every preset passes the schema', () => {
  for (const p of Object.values(PRESETS)) expect(policyConfigSchema.safeParse(full(p)).success).toBe(true);
});

test('senior preset matches D9', () => {
  const s = PRESETS.senior;
  expect([s.lookalikeStrict, s.guards.realityLens, s.guards.antiDoxxing, s.guards.imageShield]).toEqual([true, true, true, false]);
  expect(s.timers.find((t) => t.domain === 'instagram.com')).toBeUndefined();
});

test('kid preset has instagram 30m timer and it is not hard-blocked (D4)', () => {
  expect(PRESETS.kid.timers).toContainEqual({ domain: 'instagram.com', dailyLimitMin: 30 });
  expect(PRESETS.kid.blockedDomains.find((d) => d.domain === 'instagram.com')?.enabled ?? false).toBe(false);
});

test('no preset blocks a path, only domains (decision 07)', () => {
  for (const p of Object.values(PRESETS)) for (const d of p.blockedDomains) expect(d.domain).not.toContain('/');
});

test('arcade is off in every preset (D8)', () => {
  for (const p of Object.values(PRESETS)) expect(p.enableArcade).toBe(false);
});

test('presets are deep-frozen and clonePreset gives an independent copy', () => {
  expect(Object.isFrozen(PRESETS.focus.bedtime.days)).toBe(true);
  const live = clonePreset('focus');
  live.bedtime.days.pop();
  live.bedtime.enabled = true;
  expect(PRESETS.focus.bedtime.days).toHaveLength(7);
  expect(PRESETS.senior.bedtime.enabled).toBe(false);
  expect(PRESETS.senior.bedtime.days).toHaveLength(7);
});

test('schedule and timer days are optional (D43)', () => {
  expect(policyConfigSchema.safeParse({
    ...full(PRESETS.kid),
    timers: [{ domain: 'instagram.com', dailyLimitMin: 45, days: [0, 6] }],
    blockedDomains: [{ domain: 'instagram.com', category: 'social', enabled: true, schedule: { start: '21:00', end: '06:00', days: [0, 1, 2, 3, 4, 5, 6] } }],
  }).success).toBe(true);
});

test('invalid domain and bad time are rejected', () => {
  expect(policyPatchSchema.safeParse({ blockedDomains: [{ domain: 'not a domain', category: 'custom', enabled: true }] }).success).toBe(false);
  expect(policyPatchSchema.safeParse({ bedtime: { enabled: true, start: '25:00', end: '07:00', days: [1] } }).success).toBe(false);
  expect(policyPatchSchema.safeParse({ timers: [{ domain: 'instagram.com', dailyLimitMin: 30, days: [7] }] }).success).toBe(false);
});

test('grant needs an ISO expiresAt; grantSeconds maps minutes (judge: 1 min = 2 s)', () => {
  const g = { domain: 'tiktok.com', extraMin: 10, dateKey: '2026-12-16', expiresAt: '2026-12-16T06:40:00.000Z' };
  expect(grantSchema.safeParse(g).success).toBe(true);
  expect(grantSchema.safeParse({ ...g, expiresAt: undefined }).success).toBe(false);
  expect(grantSchema.safeParse({ ...g, expiresAt: '2026-12-16' }).success).toBe(false);
  expect(grantSeconds(10, false)).toBe(600);
  expect(grantSeconds(10, true)).toBe(20);
});
