import type { Bedtime, Schedule } from './policy';

const pad = (n: number) => String(n).padStart(2, '0');

/** Local calendar date as YYYY-MM-DD (usage resets when this changes). */
export function dateKey(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function toMinutes(hm: string): number {
  const [h, m] = hm.split(':').map(Number) as [number, number];
  return h * 60 + m;
}

/**
 * True when `now` is inside the window. Start is inclusive, end exclusive.
 * An overnight window (start > end) belongs to the day it starts on, so a
 * Monday 21:00–07:00 rule is still active on Tuesday at 06:00.
 * Equal start and end means the whole listed day ("block TikTok all Saturday" = 00:00–00:00, days [6]).
 */
export function isBedtime(b: Bedtime | Schedule, now: Date): boolean {
  if ('enabled' in b && !b.enabled) return false;
  const start = toMinutes(b.start);
  const end = toMinutes(b.end);
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const today = now.getDay();
  if (start === end) return b.days.includes(today);
  if (start < end) return b.days.includes(today) && nowMin >= start && nowMin < end;
  if (nowMin >= start) return b.days.includes(today);
  if (nowMin < end) return b.days.includes((today + 6) % 7);
  return false;
}

/** Minutes from now until the next HH:MM (0..1439). */
export function minutesUntil(hm: string, now: Date): number {
  return (toMinutes(hm) - (now.getHours() * 60 + now.getMinutes()) + 1440) % 1440;
}
