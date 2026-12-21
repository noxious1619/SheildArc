import { clonePreset } from '@shieldarc/shared';
import { describe, expect, test } from 'vitest';
import { DAY_SETS, describeDays, removeTimer, setTimer } from '../lib/policyEdits';

const kid = clonePreset('kid').timers; // [{ instagram.com, 30 }]

describe('setTimer', () => {
  test('adds a timer for a new site, every day', () => {
    const r = setTimer(kid, 'http://social-feed.localhost:4000/', 1, 'every');
    expect(r.error).toBeUndefined();
    expect(r.timers).toEqual([...kid, { domain: 'social-feed.localhost', dailyLimitMin: 1 }]);
  });
  test('normalizes the site like every other domain field', () => {
    expect(setTimer([], 'https://www.YouTube.com/shorts', 20, 'every').timers).toEqual([{ domain: 'youtube.com', dailyLimitMin: 20 }]);
  });
  test('weekdays and weekends set the days', () => {
    expect(setTimer([], 'youtube.com', 20, 'weekdays').timers[0]).toEqual({ domain: 'youtube.com', dailyLimitMin: 20, days: [1, 2, 3, 4, 5] });
    expect(setTimer([], 'youtube.com', 45, 'weekends').timers[0]).toEqual({ domain: 'youtube.com', dailyLimitMin: 45, days: [0, 6] });
  });
  test('replaces every timer that site had and touches no other site', () => {
    const list = [...kid, { domain: 'youtube.com', dailyLimitMin: 10, days: [0, 6] }, { domain: 'youtube.com', dailyLimitMin: 30 }];
    const r = setTimer(list, 'youtube.com', 15, 'every');
    expect(r.timers).toEqual([...kid, { domain: 'youtube.com', dailyLimitMin: 15 }]);
  });
  test('a weekend timer narrows the site\'s every-day timer to weekdays (same rule as the Rule Bar)', () => {
    const r = setTimer(kid, 'instagram.com', 60, 'weekends');
    expect(r.timers).toEqual([
      { domain: 'instagram.com', dailyLimitMin: 30, days: [1, 2, 3, 4, 5] },
      { domain: 'instagram.com', dailyLimitMin: 60, days: [0, 6] },
    ]);
  });
  test('does not mutate its input', () => {
    const list = structuredClone(kid);
    setTimer(list, 'instagram.com', 45, 'every');
    expect(list).toEqual(kid);
  });
  test('junk site or minutes outside 1–1440 → an error and no change', () => {
    for (const [site, min] of [['not a domain', 10], ['youtube.com', 0], ['youtube.com', 1441], ['youtube.com', 2.5], ['youtube.com', Number.NaN]] as const) {
      const r = setTimer(kid, site, min, 'every');
      expect(r.error, `${site} ${min}`).toBeTruthy();
      expect(r.timers).toBe(kid);
    }
  });
});

test('removeTimer drops every timer for that site only', () => {
  const list = [...kid, { domain: 'youtube.com', dailyLimitMin: 10, days: [0, 6] }];
  expect(removeTimer(list, 'youtube.com')).toEqual(kid);
  expect(removeTimer(list, 'nope.com')).toEqual(list);
});

test('describeDays', () => {
  expect(describeDays(undefined)).toBe('Every day');
  expect(describeDays(DAY_SETS.weekdays)).toBe('Weekdays');
  expect(describeDays([6, 0])).toBe('Weekends');
  expect(describeDays([1, 3])).toBe('Mon, Wed');
  expect(describeDays([0, 1, 2, 3, 4, 5, 6])).toBe('Every day');
});
