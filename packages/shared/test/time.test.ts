import { expect, test } from 'vitest';
import { dateKey, isBedtime } from '../src/time';

const b = { enabled: true, start: '21:00', end: '07:00', days: [0, 1, 2, 3, 4, 5, 6] };

test.each([
  ['20:59', false], ['21:00', true], ['23:59', true], ['00:00', true], ['06:59', true], ['07:00', false],
])('isBedtime crosses midnight at %s → %s', (hm, want) => {
  const [h, m] = hm.split(':').map(Number) as [number, number];
  expect(isBedtime(b, new Date(2026, 11, 14, h, m))).toBe(want);
});

test('bedtime respects days: Mon-only rule is off on Tue 22:00', () => {
  expect(isBedtime({ ...b, days: [1] }, new Date(2026, 11, 15, 22, 0))).toBe(false);
});

// A Mon 21:00–07:00 rule still applies at Tue 06:00 (the window started on Monday)
test('overnight window belongs to its start day', () => {
  expect(isBedtime({ ...b, days: [1] }, new Date(2026, 11, 15, 6, 0))).toBe(true);
});

test('disabled bedtime is never active', () => {
  expect(isBedtime({ ...b, enabled: false }, new Date(2026, 11, 14, 23, 0))).toBe(false);
});

test('same-day window (a Schedule without enabled) works', () => {
  const s = { start: '09:00', end: '17:00', days: [1, 2, 3, 4, 5] };
  expect(isBedtime(s, new Date(2026, 11, 14, 12, 0))).toBe(true);   // Mon noon
  expect(isBedtime(s, new Date(2026, 11, 13, 12, 0))).toBe(false);  // Sun noon
  expect(isBedtime(s, new Date(2026, 11, 14, 17, 0))).toBe(false);  // end is exclusive
});

test('dateKey uses local time', () => expect(dateKey(new Date(2026, 11, 17, 0, 5))).toBe('2026-12-17'));

test('equal start and end means the whole listed day ("block TikTok all Saturday")', () => {
  const sat = { start: '00:00', end: '00:00', days: [6] };
  expect(isBedtime(sat, new Date(2026, 11, 19, 0, 0))).toBe(true);   // Sat 00:00
  expect(isBedtime(sat, new Date(2026, 11, 19, 23, 59))).toBe(true); // Sat 23:59
  expect(isBedtime(sat, new Date(2026, 11, 20, 0, 0))).toBe(false);  // Sun 00:00
});
