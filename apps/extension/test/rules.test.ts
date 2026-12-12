import { expect, test } from 'vitest';
import { PRESETS, type PolicyConfig } from '@shieldarc/shared';
import { buildRules, type DnrRule } from '../src/sw/rules';

const EXT = 'chrome-extension://abc';
const kid = (extra: Partial<PolicyConfig> = {}): PolicyConfig =>
  ({ ...structuredClone(PRESETS.kid), version: 1, updatedAt: 't', ...extra }) as PolicyConfig;
const noon = new Date(2026, 11, 16, 12, 0); // Wednesday
const at = (d: Date, usage: Record<string, number> = {}, judge = false) => ({ now: d, usage, judge });
const re = (r: DnrRule) => new RegExp(r.condition.regexFilter!);
const forDomain = (rules: DnrRule[], d: string) => rules.filter((r) => r.action.redirect?.regexSubstitution?.includes(`d=${d}&`));

test('blocked tiktok.com → redirect rule for tiktok.com and subdomains', () => {
  const rules = buildRules(kid(), at(noon), EXT);
  const [r] = forDomain(rules, 'tiktok.com');
  expect(r).toBeDefined();
  expect(r!.action.redirect!.regexSubstitution).toBe(`${EXT}/blocked.html?d=tiktok.com&why=blocked#\\0`);
  for (const u of ['https://tiktok.com', 'https://www.tiktok.com/@x', 'http://m.tiktok.com:8080/?a=1']) expect(re(r!).test(u)).toBe(true);
  for (const u of ['https://nottiktok.com/', 'https://tiktok.com.evil.io/', 'https://tiktok.com@evil.io/', 'https://evil.io/?u=.tiktok.com'])
    expect(re(r!).test(u)).toBe(false);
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
  const granted = kid({ grants: [{ domain: 'instagram.com', extraMin: 10, dateKey: '2026-12-16' }] });
  expect(forDomain(buildRules(granted, at(noon, { 'instagram.com': 1800 }), EXT), 'instagram.com')).toHaveLength(0);
  const yesterday = kid({ grants: [{ domain: 'instagram.com', extraMin: 10, dateKey: '2026-12-15' }] });
  expect(forDomain(buildRules(yesterday, at(noon, { 'instagram.com': 1800 }), EXT), 'instagram.com')).toHaveLength(1);
});

test('judge mode: instagram limit is 30 s, a 10 min grant is 20 s', () => {
  expect(forDomain(buildRules(kid(), at(noon, { 'instagram.com': 30 }, true), EXT), 'instagram.com')).toHaveLength(1);
  expect(forDomain(buildRules(kid(), at(noon, { 'instagram.com': 29 }, true), EXT), 'instagram.com')).toHaveLength(0);
  const granted = kid({ grants: [{ domain: 'instagram.com', extraMin: 10, dateKey: '2026-12-16' }] });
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

test('a grant lifts a hard block until it is used up', () => {
  const p = kid({ grants: [{ domain: 'tiktok.com', extraMin: 10, dateKey: '2026-12-16' }] });
  expect(forDomain(buildRules(p, at(noon, { 'tiktok.com': 599 }), EXT), 'tiktok.com')).toHaveLength(0);
  expect(forDomain(buildRules(p, at(noon, { 'tiktok.com': 600 }), EXT), 'tiktok.com')).toHaveLength(1);
});

test('a grant during bedtime adds a higher-priority allow rule for that domain', () => {
  const p = kid({ grants: [{ domain: 'wikipedia.org', extraMin: 10, dateKey: '2026-12-16' }] });
  const rules = buildRules(p, at(new Date(2026, 11, 16, 22, 0), { 'wikipedia.org': 10 }), EXT);
  const bed = rules.find((r) => r.action.redirect?.regexSubstitution?.includes('why=bedtime'))!;
  const allow = rules.find((r) => r.action.type === 'allow')!;
  expect(allow.condition.requestDomains).toEqual(['wikipedia.org']);
  expect(allow.priority).toBeGreaterThan(bed.priority);
});
