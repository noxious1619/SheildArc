import { PRESETS, clonePreset, type PolicyConfig } from '@shieldarc/shared';
import { describe, expect, test } from 'vitest';
import {
  AI_OFFLINE, AI_READY, ALL_LABELS, DEV_MODE_CONFIRM, GUARD_SUBTITLES, PRIVACY_TEXT, dailyLimitToday, gaugeText, minutesLeft, timerToday,
  syncChipText, timeAgo, usedSeconds,
} from '../lib/controlRoom';
import {
  addSite, deleteSite, groupSites, guardPatch, isEntirelyBlocked, setBedtimeTime, setEntireBlock, toggleBedtimeDay, toggleSite,
} from '../lib/policyEdits';
import { GUARD_LABELS } from '../lib/unlock';

const kid = clonePreset('kid');
const live = (over: Partial<PolicyConfig> = {}): PolicyConfig => ({ ...kid, version: 5, updatedAt: '2026-12-15T10:00:00.000Z', ...over });
const sites = () => structuredClone(kid.blockedDomains);

describe('site edits change only the named entry', () => {
  test('toggle', () => {
    const out = toggleSite(sites(), 'tiktok.com', false);
    expect(out.find((s) => s.domain === 'tiktok.com')?.enabled).toBe(false);
    expect(out.find((s) => s.domain === 'discord.com')).toEqual(kid.blockedDomains[1]);
    expect(out).toHaveLength(2);
  });
  test('toggle does not mutate its input', () => {
    const list = sites();
    toggleSite(list, 'tiktok.com', false);
    expect(list).toEqual(kid.blockedDomains);
  });
  test('delete', () => {
    expect(deleteSite(sites(), 'tiktok.com').map((s) => s.domain)).toEqual(['discord.com']);
  });
  test('toggling or deleting an unknown site changes nothing', () => {
    expect(toggleSite(sites(), 'nope.com', true)).toEqual(kid.blockedDomains);
    expect(deleteSite(sites(), 'nope.com')).toEqual(kid.blockedDomains);
  });
  test('add uses the KNOWN_SITES category, else custom', () => {
    const a = addSite(sites(), 'https://www.Reddit.com/r/x');
    expect(a).toMatchObject({ added: true, domain: 'reddit.com' });
    expect(a.list.at(-1)).toEqual({ domain: 'reddit.com', category: 'social', enabled: true });
    expect(a.list.slice(0, 2)).toEqual(kid.blockedDomains);
    expect(addSite(sites(), 'example.org').list.at(-1)).toEqual({ domain: 'example.org', category: 'custom', enabled: true });
  });
  test('adding a duplicate → no change', () => {
    const a = addSite(sites(), 'WWW.TikTok.com');
    expect(a.added).toBe(false);
    expect(a.list).toEqual(kid.blockedDomains);
  });
  test('adding junk → an error and no change', () => {
    const a = addSite(sites(), 'not a domain');
    expect(a.added).toBe(false);
    expect(a.error).toBeTruthy();
    expect(a.list).toEqual(kid.blockedDomains);
  });
  test('grouped by category, in a fixed order', () => {
    const g = groupSites([...sites(), { domain: 'netflix.com', category: 'streaming', enabled: true }]);
    expect(g.map((x) => x.category)).toEqual(['social', 'chat', 'streaming']);
    expect(g[0]!.sites.map((s) => s.domain)).toEqual(['tiktok.com']);
  });
});

describe('Block Instagram Entirely', () => {
  test('adds an enabled, schedule-free entry when there is none', () => {
    const out = setEntireBlock(sites(), 'instagram.com', true);
    expect(out.at(-1)).toEqual({ domain: 'instagram.com', category: 'social', enabled: true });
    expect(isEntirelyBlocked(out, 'instagram.com')).toBe(true);
  });
  test('clears a schedule and enables an existing entry, touching nothing else', () => {
    const list = [...sites(), { domain: 'instagram.com', category: 'social' as const, enabled: false, schedule: { start: '20:00', end: '22:00', days: [1] } }];
    const out = setEntireBlock(list, 'instagram.com', true);
    const ig = out.find((s) => s.domain === 'instagram.com')!;
    expect(ig.enabled).toBe(true);
    expect('schedule' in ig).toBe(false);
    expect(out.slice(0, 2)).toEqual(kid.blockedDomains);
  });
  test('a scheduled entry is not "entirely" blocked', () => {
    const list = [{ domain: 'instagram.com', category: 'social' as const, enabled: true, schedule: { start: '20:00', end: '22:00', days: [1] } }];
    expect(isEntirelyBlocked(list, 'instagram.com')).toBe(false);
  });
  test('off keeps the entry but disables it', () => {
    const on = setEntireBlock(sites(), 'instagram.com', true);
    const off = setEntireBlock(on, 'instagram.com', false);
    expect(off.find((s) => s.domain === 'instagram.com')?.enabled).toBe(false);
    expect(isEntirelyBlocked(off, 'instagram.com')).toBe(false);
  });
  test('off with no entry adds nothing', () => {
    expect(setEntireBlock(sites(), 'instagram.com', false)).toEqual(kid.blockedDomains);
  });
});

describe('bedtime and guards', () => {
  test('weekday toggle adds and removes one day, sorted', () => {
    const b = { enabled: true, start: '21:00', end: '07:00', days: [1, 3] };
    expect(toggleBedtimeDay(b, 2).days).toEqual([1, 2, 3]);
    expect(toggleBedtimeDay(b, 1).days).toEqual([3]);
    expect(b.days).toEqual([1, 3]);
    expect(toggleBedtimeDay(b, 2)).toMatchObject({ enabled: true, start: '21:00', end: '07:00' });
  });
  test('start/end change only that field and ignore a non HH:MM value', () => {
    const b = kid.bedtime;
    expect(setBedtimeTime(b, 'start', '22:30')).toMatchObject({ start: '22:30', end: '07:00' });
    expect(setBedtimeTime(b, 'end', '')).toEqual(b);
    expect(setBedtimeTime(b, 'end', '25:00')).toEqual(b);
  });
  test('a guard patch rebuilds from the live guards', () => {
    expect(guardPatch(live(), 'realityLens', true)).toEqual({ guards: { ...kid.guards, realityLens: true } });
  });
});

describe('Instagram minutes left', () => {
  const monday = new Date(2026, 11, 14, 12, 0); // Mon 14 Dec 2026, local
  const today = '2026-12-14';
  const p = (timers: PolicyConfig['timers'], grants: PolicyConfig['grants'] = []) => ({ timers, grants });
  const g = (dk: string, extraMin: number, domain = 'instagram.com') => ({ domain, extraMin, dateKey: dk, expiresAt: '2026-12-14T13:00:00.000Z' });

  test('limit is the daily limit plus today\'s grants', () => {
    expect(dailyLimitToday(p([{ domain: 'instagram.com', dailyLimitMin: 30 }], [g(today, 10), g(today, 5)]), 'instagram.com', monday)).toBe(45);
  });
  test('grants from other days or other sites are ignored', () => {
    expect(dailyLimitToday(p([{ domain: 'instagram.com', dailyLimitMin: 30 }], [g('2026-12-13', 10), g(today, 7, 'tiktok.com')]), 'instagram.com', monday)).toBe(30);
  });
  test('a timer that does not apply on this weekday gives no limit', () => {
    const weekendOnly = p([{ domain: 'instagram.com', dailyLimitMin: 45, days: [0, 6] }], [g(today, 10)]);
    expect(dailyLimitToday(weekendOnly, 'instagram.com', monday)).toBeNull();
    expect(dailyLimitToday(weekendOnly, 'instagram.com', new Date(2026, 11, 13, 12, 0))).toBe(45); // Sunday, but today's grants are keyed to the date
  });
  test('no timer at all gives no limit', () => {
    expect(dailyLimitToday(p([]), 'instagram.com', monday)).toBeNull();
  });
  test('minutes left rounds down and never goes below 0', () => {
    expect(minutesLeft(30, 0)).toBe(30);
    expect(minutesLeft(30, 6 * 60 + 30)).toBe(23);
    expect(minutesLeft(30, 40 * 60)).toBe(0);
  });
  test('used seconds come from the usage list for that domain', () => {
    expect(usedSeconds([{ domain: 'tiktok.com', seconds: 5 }, { domain: 'instagram.com', seconds: 90 }], 'instagram.com')).toBe(90);
    expect(usedSeconds([], 'instagram.com')).toBe(0);
  });
});

describe('sync chip text', () => {
  test('no sync yet → n/a', () => expect(syncChipText(undefined, 5)).toBe('Chrome sync: n/a'));
  test('applied the live version → the measured ms', () => {
    expect(syncChipText({ appliedVersion: 5, syncMs: 230, dnrRuleCount: 4, at: 'x' }, 5)).toBe('Chrome sync 230 ms · Local');
  });
  test('behind the live version → waiting', () => {
    expect(syncChipText({ appliedVersion: 4, syncMs: 230, dnrRuleCount: 4, at: 'x' }, 5)).toBe('Chrome sync: waiting…');
  });
  test('applied but never timed → says applied, invents no number', () => {
    expect(syncChipText({ appliedVersion: 5, syncMs: null, dnrRuleCount: 4, at: 'x' }, 5)).toBe('Chrome sync: applied');
  });
});

test('timeAgo', () => {
  const now = Date.parse('2026-12-15T10:00:00Z');
  expect(timeAgo('2026-12-15T09:59:50Z', now)).toBe('Just now');
  expect(timeAgo('2026-12-15T09:56:00Z', now)).toBe('4m ago');
  expect(timeAgo('2026-12-15T07:00:00Z', now)).toBe('3h ago');
  expect(timeAgo('2026-12-13T07:00:00Z', now)).toBe('2d ago');
  expect(timeAgo('junk', now)).toBe('');
});

describe('wording', () => {
  test('no label says VLM, SLM or 0 bytes', () => {
    for (const s of ALL_LABELS) expect(s, s).not.toMatch(/\bVLM\b|\bSLM\b|0\s*bytes/i);
  });
  test('the privacy text is the D22 wording, and guard labels are the approved ones', () => {
    expect(PRIVACY_TEXT).toBe('Zero content uploaded: no raw images, chats or browsing history ever leave the laptop.');
    expect(Object.values(GUARD_LABELS)).toEqual(['Image blur', 'Self-harm shield', 'Phishing banner', 'Chatbot Supervisor', 'Reality Lens', 'Anti-doxxing']);
    expect(Object.keys(GUARD_SUBTITLES)).toEqual(Object.keys(GUARD_LABELS));
  });
  test('the AI and Dev Mode strings', () => {
    expect(AI_READY).toBe('On-Device AI · ready');
    expect(AI_OFFLINE).toBe('Local AI Engine Offline');
    expect(DEV_MODE_CONFIRM).toBe('Dev Mode pauses tamper alerts');
  });
  test('presets still intact', () => expect(PRESETS.kid.timers[0]?.dailyLimitMin).toBe(30));
});

describe('Instagram gauge in Judge Demo Mode (#20 review: same formula as the extension)', () => {
  const monday = new Date(2026, 11, 14, 12, 0);
  const today = '2026-12-14';
  const grant = { domain: 'instagram.com', extraMin: 10, dateKey: today, expiresAt: '2026-12-14T13:00:00.000Z' };
  const p = { timers: [{ domain: 'instagram.com', dailyLimitMin: 30 }], grants: [grant] };

  test('judge on, 25 s used, 30-min limit, one 10-min grant → 25 s left (30 s + 20 s − 25 s)', () => {
    expect(timerToday(p, 'instagram.com', monday, true, 25)).toEqual({ limitSec: 50, leftSec: 25 });
  });
  test('judge off: minutes, as before (30 + 10 min)', () => {
    expect(timerToday(p, 'instagram.com', monday, false, 25)).toEqual({ limitSec: 2400, leftSec: 2375 });
  });
  test('never below 0; no timer today → null', () => {
    expect(timerToday(p, 'instagram.com', monday, true, 999)!.leftSec).toBe(0);
    expect(timerToday({ timers: [], grants: [] }, 'instagram.com', monday, true, 0)).toBeNull();
  });
  test('text: seconds and "demo" in Judge Mode, whole minutes otherwise', () => {
    expect(gaugeText({ limitSec: 50, leftSec: 25 }, true)).toEqual({ left: '25 s', of: '50 s · demo' });
    expect(gaugeText({ limitSec: 2400, leftSec: 2375 }, false)).toEqual({ left: '39 min', of: '40 min' });
  });
  test('the timer for today is the one whose days include today (non-overlapping timers, #12)', () => {
    const split = { timers: [{ domain: 'instagram.com', dailyLimitMin: 30, days: [1, 2, 3, 4, 5] }, { domain: 'instagram.com', dailyLimitMin: 45, days: [0, 6] }], grants: [] };
    expect(timerToday(split, 'instagram.com', monday, false, 0)!.limitSec).toBe(1800);
    expect(timerToday(split, 'instagram.com', new Date(2026, 11, 13, 12, 0), false, 0)!.limitSec).toBe(2700);
  });
});
