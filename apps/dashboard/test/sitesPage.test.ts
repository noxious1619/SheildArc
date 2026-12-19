import { clonePreset, type Grant, type SiteTimer, type SystemState } from '@shieldarc/shared';
import { describe, expect, test } from 'vitest';
import { blocklistBadge, dnrStatus, oneTapSuggestions, SITES_LABELS, timerRows } from '../lib/sitesPage';

const base = () => ({ ...clonePreset('kid'), grants: [] as Grant[] });
const g = (domain: string, dateKey: string, extraMin: number): Grant => ({ domain, dateKey, extraMin, expiresAt: `${dateKey}T23:59:59.000Z` });
// Mon 14 Dec 2026, 18:00 local.
const MON = new Date(2026, 11, 14, 18, 0, 0);
const SAT = new Date(2026, 11, 19, 18, 0, 0);

describe('timerRows', () => {
  test('one row per timer that applies today, with usage and today\'s grants', () => {
    const p = base();
    p.timers = [{ domain: 'instagram.com', dailyLimitMin: 30 }, { domain: 'youtube.com', dailyLimitMin: 60, days: [1, 2, 3, 4, 5] }];
    p.grants = [g('instagram.com', '2026-12-14', 10), g('instagram.com', '2026-12-13', 99)];
    const rows = timerRows(p, [{ domain: 'instagram.com', seconds: 6 * 60 }], MON, false);
    expect(rows).toEqual([
      { domain: 'instagram.com', name: 'Instagram', limitSec: 2400, usedSec: 360, leftSec: 2040, left: '34 min', of: '40 min', grantedMin: 10 },
      { domain: 'youtube.com', name: 'YouTube', limitSec: 3600, usedSec: 0, leftSec: 3600, left: '60 min', of: '60 min', grantedMin: 0 },
    ]);
  });
  test('a timer for other days is left out', () => {
    const p = base();
    p.timers = [{ domain: 'youtube.com', dailyLimitMin: 60, days: [1, 2, 3, 4, 5] }];
    expect(timerRows(p, [], SAT, false)).toEqual([]);
  });
  test('Judge Demo Mode: limit minutes are seconds, grant minutes are 2 s, marked demo', () => {
    const p = base();
    p.timers = [{ domain: 'instagram.com', dailyLimitMin: 30 }];
    p.grants = [g('instagram.com', '2026-12-14', 5)];
    const [r] = timerRows(p, [{ domain: 'instagram.com', seconds: 12 }], MON, true);
    expect(r).toMatchObject({ limitSec: 40, leftSec: 28, left: '28 s', of: '40 s · demo' });
  });
  test('used over the limit → 0 left, never negative', () => {
    const p = base();
    p.timers = [{ domain: 'instagram.com', dailyLimitMin: 1 }];
    expect(timerRows(p, [{ domain: 'instagram.com', seconds: 500 }], MON, false)[0]).toMatchObject({ leftSec: 0, left: '0 min' });
  });
  test('two timers for one domain: the first matching today wins, like the extension', () => {
    const p = base();
    const t: SiteTimer[] = [{ domain: 'instagram.com', dailyLimitMin: 30, days: [1, 2, 3, 4, 5] }, { domain: 'instagram.com', dailyLimitMin: 45, days: [0, 6] }];
    p.timers = t;
    expect(timerRows(p, [], MON, false).map((r) => r.of)).toEqual(['30 min']);
    expect(timerRows(p, [], SAT, false).map((r) => r.of)).toEqual(['45 min']);
  });
});

describe('blocklistBadge', () => {
  test('counts enabled blocks and today\'s timers', () => {
    const p = base();
    p.blockedDomains = [
      { domain: 'tiktok.com', category: 'social', enabled: true },
      { domain: 'omegle.com', category: 'chat', enabled: true },
      { domain: 'reddit.com', category: 'custom', enabled: false },
    ];
    p.timers = [{ domain: 'instagram.com', dailyLimitMin: 30 }];
    expect(blocklistBadge(p, MON)).toBe('2 Blocked · 1 Timer');
    p.timers.push({ domain: 'youtube.com', dailyLimitMin: 60 });
    expect(blocklistBadge(p, MON)).toBe('2 Blocked · 2 Timers');
  });
});

describe('oneTapSuggestions', () => {
  test('only sites that are not on the list yet', () => {
    const p = base();
    p.blockedDomains = [{ domain: 'x.com', category: 'social', enabled: true }];
    expect(oneTapSuggestions(p.blockedDomains)).toEqual(['snapchat.com', 'discord.com']);
  });
});

describe('dnrStatus', () => {
  const sync = (s: Partial<NonNullable<SystemState['sync']>> = {}) => ({ appliedVersion: 7, syncMs: 34, dnrRuleCount: 9, at: '2026-12-14T12:29:50.000Z', ...s });
  const now = Date.parse('2026-12-14T12:30:00.000Z');
  test('in sync: the measured numbers, nothing made up', () => {
    expect(dnrStatus(sync(), 7, true, now)).toEqual({
      tone: 'ok', chip: '✓ Synced in 34 ms', lines: ['9 DNR rules applied · policy v7', 'Last apply: Just now', 'Local Manifest V3 DNR · zero content uploaded'],
    });
  });
  test('extension behind the policy → waiting', () => {
    expect(dnrStatus(sync({ appliedVersion: 6 }), 7, true, now)).toMatchObject({ tone: 'wait', chip: 'Waiting for Chrome…' });
  });
  test('no sync time measured → says applied, no number', () => {
    expect(dnrStatus(sync({ syncMs: null }), 7, true, now).chip).toBe('✓ Applied');
  });
  test('extension offline → says so, keeps the last numbers it reported', () => {
    const s = dnrStatus(sync(), 7, false, now);
    expect(s.tone).toBe('off');
    expect(s.chip).toBe('Extension offline');
    expect(s.lines[0]).toBe('9 DNR rules applied · policy v7');
  });
  test('never heard from the extension', () => {
    expect(dnrStatus(undefined, 7, false, now)).toEqual({ tone: 'off', chip: 'Extension offline', lines: ['No heartbeat from the extension yet'] });
  });
});

test('wording: no banned terms in the page labels', () => {
  for (const l of SITES_LABELS) expect(l).not.toMatch(/\bVLM\b|\bSLM\b|0 bytes|0 B\b/);
});
