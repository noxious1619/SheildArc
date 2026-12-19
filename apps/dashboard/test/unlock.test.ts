import { GUARD_IDS, PRESETS } from '@shieldarc/shared';
import { expect, test } from 'vitest';
import { countdown, guardsOnCount, presetSummary, safeNext, secondsUntil, shortHash } from '../lib/unlock';
import { createTokenStore } from '../lib/token';

const ALL = Object.entries(PRESETS) as Array<[keyof typeof PRESETS, (typeof PRESETS)[keyof typeof PRESETS]]>;

test('the Kid summary says "Instagram 30m" (it comes from the preset, not from text)', () => {
  const kid = presetSummary(PRESETS.kid);
  expect(kid).toContain('Instagram 30m');
  expect(kid).toEqual(expect.arrayContaining(['TikTok blocked', 'Discord blocked', 'Shorts hidden', 'Bedtime 21:00–07:00', 'Image blur (strict)']));
  expect(kid).not.toContain('Instagram blocked'); // the design said so, but Kid only limits Instagram
  expect(presetSummary(PRESETS.teen)).toContain('Instagram 60m'); // follows the data
});

test("Senior's summary shows the phishing banner as strict, and no image blur", () => {
  const senior = presetSummary(PRESETS.senior);
  expect(senior).toContain('Phishing banner (strict)');
  expect(senior.some((s) => s.startsWith('Image blur'))).toBe(false);
  expect(presetSummary(PRESETS.kid)).toContain('Phishing banner');
  expect(presetSummary(PRESETS.kid)).not.toContain('Phishing banner (strict)');
});

test('every guard that is on appears once, and none that is off does', () => {
  const labels = ['Image blur', 'Self-harm shield', 'Phishing banner', 'Chatbot Supervisor', 'Reality Lens', 'Anti-doxxing'];
  for (const [id, p] of ALL) {
    const chips = presetSummary(p);
    const shown = labels.filter((l) => chips.some((c) => c === l || c.startsWith(`${l} (`)));
    expect(shown, id).toHaveLength(GUARD_IDS.filter((g) => p.guards[g]).length);
    expect(guardsOnCount(p.guards), id).toBe(shown.length);
  }
});

test('a scheduled block and a disabled one are described correctly', () => {
  const p = {
    ...PRESETS.focus,
    blockedDomains: [
      { domain: 'youtube.com', category: 'streaming' as const, enabled: true, schedule: { start: '20:00', end: '06:00', days: [0, 1, 2, 3, 4, 5, 6] } },
      { domain: 'reddit.com', category: 'social' as const, enabled: false },
      { domain: 'example.org', category: 'custom' as const, enabled: true },
    ],
  };
  const s = presetSummary(p);
  expect(s).toContain('YouTube blocked 20:00–06:00');
  expect(s).toContain('example.org blocked');
  expect(s.join(' ')).not.toMatch(/reddit/i);
});

test('no summary contains VLM, SLM or "0 bytes"', () => {
  for (const [id, p] of ALL) expect(presetSummary(p).join(' | '), id).not.toMatch(/\b(VLM|SLM)\b|0\s*bytes/i);
});

test('the countdown formatter: 47 s → "0:47", 0 → unlocked (null)', () => {
  expect(countdown(47)).toBe('0:47');
  expect(countdown(125)).toBe('2:05');
  expect(countdown(9)).toBe('0:09');
  expect(countdown(46.2)).toBe('0:47'); // never shows 0:00 while still locked
  expect(countdown(0)).toBeNull();
  expect(countdown(-3)).toBeNull();
});

test('secondsUntil rounds up and is 0 for a bad or past time', () => {
  const now = Date.parse('2026-12-16T00:00:00.000Z');
  expect(secondsUntil('2026-12-16T00:00:46.100Z', now)).toBe(47);
  expect(secondsUntil('2026-12-15T23:59:00.000Z', now)).toBe(0);
  expect(secondsUntil('nonsense', now)).toBe(0);
});

test('safeNext keeps internal paths and turns everything else into "/"', () => {
  expect(safeNext('/alerts')).toBe('/alerts');
  expect(safeNext('/sites?tab=timers#top')).toBe('/sites?tab=timers#top');
  for (const bad of ['//evil.com', 'https://x', 'http://localhost:3000/alerts', '/\\evil.com', '\\\\evil.com', 'javascript:alert(1)', 'alerts', '', '/a\nb', '/unlock', '/unlock?next=/alerts', null, undefined]) {
    expect(safeNext(bad as string | null | undefined), String(bad)).toBe('/');
  }
});

test('shortHash keeps six characters and an ellipsis', () => {
  expect(shortHash('a1b2c3d4e5f6a7b8')).toBe('a1b2c3…');
  expect(shortHash('abc')).toBe('abc');
});

test('the token store also reports when the token expires (so the screen can go back to the PIN pad)', () => {
  const m = new Map<string, string>();
  const storage = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
  const store = createTokenStore(storage, () => 0);
  expect(store.expiresAt()).toBeNull();
  store.set('t', '2026-12-16T01:00:00.000Z');
  expect(store.expiresAt()).toBe(Date.parse('2026-12-16T01:00:00.000Z'));
  store.clear();
  expect(store.expiresAt()).toBeNull();
});
