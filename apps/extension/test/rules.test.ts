import { expect, test } from 'vitest';
import { PRESETS, type PolicyConfig } from '@shieldarc/shared';
import { buildRules, nextGrantExpiry, redirectFor, type DnrRule } from '../src/sw/rules';

const EXT = 'chrome-extension://abc';
const kid = (extra: Partial<PolicyConfig> = {}): PolicyConfig =>
  ({ ...structuredClone(PRESETS.kid), version: 1, updatedAt: 't', ...extra }) as PolicyConfig;
const noon = new Date(2026, 11, 16, 12, 0); // Wednesday
const exp = (mins: number, from = noon) => new Date(from.getTime() + mins * 60_000).toISOString();
const at = (d: Date, usage: Record<string, number> = {}, judge = false) => ({ now: d, usage, judge });
const re = (r: DnrRule) => new RegExp(r.condition.regexFilter!);
const forDomain = (rules: DnrRule[], d: string) => rules.filter((r) => r.action.redirect?.regexSubstitution?.includes(`d=${d}&`));

test('blocked tiktok.com → redirect rule for tiktok.com and subdomains', () => {
  const rules = buildRules(kid(), at(noon), EXT);
  const [r] = forDomain(rules, 'tiktok.com');
  expect(r).toBeDefined();
  expect(r!.action.redirect!.regexSubstitution).toBe(`${EXT}/blocked.html?d=tiktok.com&why=blocked#\\0`);
  // Host matching is Chrome's (canonical host incl. subdomains, userinfo, trailing dot); see the smoke test.
  expect(r!.condition.requestDomains).toEqual(['tiktok.com']);
  expect(re(r!).test('https://user@www.tiktok.com./x')).toBe(true);
  expect(r!.condition.resourceTypes).toEqual(['main_frame']);
});

test('rule ids are 1..N', () => {
  const rules = buildRules(kid(), at(new Date(2026, 11, 16, 22, 0)), EXT);
  expect(rules.map((r) => r.id)).toEqual(rules.map((_, i) => i + 1));
});

test('bedtime 21:00–07:00 at 22:00 → catch-all rule present, localhost excluded', () => {
  const rules = buildRules(kid(), at(new Date(2026, 11, 16, 22, 0)), EXT);
  const bed = rules.find((r) => r.action.redirect?.regexSubstitution?.includes('why=bedtime'));
  expect(bed).toBeDefined();
  expect(bed!.condition.excludedRequestDomains).toEqual(expect.arrayContaining(['localhost', '127.0.0.1']));
  expect(buildRules(kid(), at(noon), EXT).some((r) => r.action.redirect?.regexSubstitution?.includes('why=bedtime'))).toBe(false);
});

test('instagram at 1800 s of 1800 → timeup rule; with a 10 min grant → no rule', () => {
  expect(forDomain(buildRules(kid(), at(noon, { 'instagram.com': 1799 }), EXT), 'instagram.com')).toHaveLength(0);
  const up = forDomain(buildRules(kid(), at(noon, { 'instagram.com': 1800 }), EXT), 'instagram.com');
  expect(up[0]!.action.redirect!.regexSubstitution).toContain('why=timeup');
  const granted = kid({ grants: [{ domain: 'instagram.com', extraMin: 10, dateKey: '2026-12-16', expiresAt: exp(10) }] });
  expect(forDomain(buildRules(granted, at(noon, { 'instagram.com': 1800 }), EXT), 'instagram.com')).toHaveLength(0);
  const yesterday = kid({ grants: [{ domain: 'instagram.com', extraMin: 10, dateKey: '2026-12-15', expiresAt: exp(-1430) }] });
  expect(forDomain(buildRules(yesterday, at(noon, { 'instagram.com': 1800 }), EXT), 'instagram.com')).toHaveLength(1);
});

test('judge mode: instagram limit is 30 s, a 10 min grant is 20 s', () => {
  expect(forDomain(buildRules(kid(), at(noon, { 'instagram.com': 30 }, true), EXT), 'instagram.com')).toHaveLength(1);
  expect(forDomain(buildRules(kid(), at(noon, { 'instagram.com': 29 }, true), EXT), 'instagram.com')).toHaveLength(0);
  const granted = kid({ grants: [{ domain: 'instagram.com', extraMin: 10, dateKey: '2026-12-16', expiresAt: exp(10) }] });
  expect(forDomain(buildRules(granted, at(noon, { 'instagram.com': 49 }, true), EXT), 'instagram.com')).toHaveLength(0);
  expect(forDomain(buildRules(granted, at(noon, { 'instagram.com': 50 }, true), EXT), 'instagram.com')).toHaveLength(1);
});

test('disabled blockedDomain → no rule', () => {
  const p = kid({ blockedDomains: [{ domain: 'tiktok.com', category: 'social', enabled: false }] });
  expect(forDomain(buildRules(p, at(noon), EXT), 'tiktok.com')).toHaveLength(0);
});

test('instagram schedule 21:00–06:00: rule at 22:00, no rule at 12:00', () => {
  const p = kid({ bedtime: { ...PRESETS.kid.bedtime, enabled: false, days: [] },
    blockedDomains: [{ domain: 'instagram.com', category: 'social', enabled: true, schedule: { start: '21:00', end: '06:00', days: [0, 1, 2, 3, 4, 5, 6] } }] });
  const late = forDomain(buildRules(p, at(new Date(2026, 11, 16, 22, 0)), EXT), 'instagram.com');
  expect(late[0]!.action.redirect!.regexSubstitution).toContain('why=scheduled');
  expect(forDomain(buildRules(p, at(noon), EXT), 'instagram.com').filter((r) => r.action.redirect!.regexSubstitution!.includes('scheduled'))).toHaveLength(0);
});

test('weekend-only timer on a Wednesday → no timeup rule', () => {
  const p = kid({ timers: [{ domain: 'instagram.com', dailyLimitMin: 30, days: [0, 6] }] });
  expect(forDomain(buildRules(p, at(noon, { 'instagram.com': 99999 }), EXT), 'instagram.com')).toHaveLength(0);
});

test('a grant lifts a hard block until expiresAt, without any usage (Dishant #2 blocker)', () => {
  const p = kid({ grants: [{ domain: 'tiktok.com', extraMin: 10, dateKey: '2026-12-16', expiresAt: exp(10) }] });
  expect(forDomain(buildRules(p, at(noon), EXT), 'tiktok.com')).toHaveLength(0);
  expect(forDomain(buildRules(p, at(new Date(noon.getTime() + 599_000)), EXT), 'tiktok.com')).toHaveLength(0);
  expect(forDomain(buildRules(p, at(new Date(noon.getTime() + 600_000)), EXT), 'tiktok.com')).toHaveLength(1);
});

test('a grant lifts a hard block on a timed domain even when its usage is past the grant (Lock Now + Ask)', () => {
  const p = kid({ blockedDomains: [{ domain: 'instagram.com', category: 'social', enabled: true }],
    grants: [{ domain: 'instagram.com', extraMin: 10, dateKey: '2026-12-16', expiresAt: exp(10) }] });
  expect(forDomain(buildRules(p, at(noon, { 'instagram.com': 900 }), EXT), 'instagram.com')).toHaveLength(0);
});

test('nextGrantExpiry → earliest future expiry today, else null', () => {
  const p = kid({ grants: [
    { domain: 'tiktok.com', extraMin: 10, dateKey: '2026-12-16', expiresAt: exp(10) },
    { domain: 'discord.com', extraMin: 5, dateKey: '2026-12-16', expiresAt: exp(5) },
    { domain: 'netflix.com', extraMin: 5, dateKey: '2026-12-16', expiresAt: exp(-1) },
  ] });
  expect(nextGrantExpiry(p, noon)).toBe(Date.parse(exp(5)));
  expect(nextGrantExpiry(kid(), noon)).toBeNull();
});

test('redirectFor mirrors DNR for open tabs: domain block, bedtime, allow wins, localhost and non-http untouched', () => {
  const night = new Date(2026, 11, 16, 22, 0);
  const plain = buildRules(kid(), at(noon), EXT);
  expect(redirectFor('https://m.tiktok.com/@x', plain)).toBe(`${EXT}/blocked.html?d=tiktok.com&why=blocked#https://m.tiktok.com/@x`);
  expect(redirectFor('https://nottiktok.com/', plain)).toBeNull();
  expect(redirectFor('https://wikipedia.org/', plain)).toBeNull();
  const bed = buildRules(kid({ grants: [{ domain: 'wikipedia.org', extraMin: 10, dateKey: '2026-12-16', expiresAt: exp(10, night) }] }), at(night), EXT);
  expect(redirectFor('https://example.com/', bed)).toBe(`${EXT}/blocked.html?why=bedtime#https://example.com/`);
  expect(redirectFor('https://en.wikipedia.org/', bed)).toBeNull();
  expect(redirectFor('http://social-feed.localhost:4000/', bed)).toBeNull();
  expect(redirectFor('chrome://settings', bed)).toBeNull();
});

test('a grant during bedtime adds a higher-priority allow rule for that domain', () => {
  const night = new Date(2026, 11, 16, 22, 0);
  const p = kid({ grants: [{ domain: 'wikipedia.org', extraMin: 10, dateKey: '2026-12-16', expiresAt: exp(10, night) }] });
  const rules = buildRules(p, at(night), EXT);
  const bed = rules.find((r) => r.action.redirect?.regexSubstitution?.includes('why=bedtime'))!;
  const allow = rules.find((r) => r.action.type === 'allow')!;
  expect(allow.condition.requestDomains).toEqual(['wikipedia.org']);
  expect(allow.priority).toBeGreaterThan(bed.priority);
});
