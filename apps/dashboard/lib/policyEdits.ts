import {
  KNOWN_SITES, domainSchema, type Bedtime, type BlockedDomain, type GuardId, type PolicyPatch, type SiteTimer,
} from '@shieldarc/shared';

// Pure list edits. Each one takes the LIVE list and returns a new one in which only the named entry changed,
// so a toggle can never overwrite what the Rule Bar or another tab just changed elsewhere in the list.

const known = new Map(Object.values(KNOWN_SITES).map((s) => [s.domain, s]));

export const toggleSite = (list: BlockedDomain[], domain: string, enabled: boolean): BlockedDomain[] =>
  list.map((s) => (s.domain === domain ? { ...s, enabled } : s));

export const deleteSite = (list: BlockedDomain[], domain: string): BlockedDomain[] => list.filter((s) => s.domain !== domain);

export interface AddResult { list: BlockedDomain[]; added: boolean; domain?: string; error?: string }

/** Validates with the shared `domainSchema`. A duplicate or an invalid domain returns the list unchanged. */
export function addSite(list: BlockedDomain[], input: string): AddResult {
  const parsed = domainSchema.safeParse(input);
  if (!parsed.success) return { list, added: false, error: 'That is not a website address.' };
  const domain = parsed.data;
  if (list.some((s) => s.domain === domain)) return { list, added: false, domain, error: `${domain} is already in the list.` };
  return { list: [...list, { domain, category: known.get(domain)?.category ?? 'custom', enabled: true }], added: true, domain };
}

/** "Blocked entirely" = the entry is on and has no schedule. */
export const isEntirelyBlocked = (list: BlockedDomain[], domain: string): boolean =>
  list.some((s) => s.domain === domain && s.enabled && !s.schedule);

/** On: enable the entry and clear its schedule (or add one). Off: disable it, keeping the entry. */
export function setEntireBlock(list: BlockedDomain[], domain: string, on: boolean): BlockedDomain[] {
  const has = list.some((s) => s.domain === domain);
  if (!on) return has ? toggleSite(list, domain, false) : list;
  if (!has) return [...list, { domain, category: known.get(domain)?.category ?? 'custom', enabled: true }];
  return list.map((s) => {
    if (s.domain !== domain) return s;
    const { schedule: _cleared, ...rest } = s;
    return { ...rest, enabled: true };
  });
}

const CATEGORY_ORDER: BlockedDomain['category'][] = ['social', 'chat', 'streaming', 'custom'];
export const CATEGORY_LABELS: Record<BlockedDomain['category'], string> = { social: 'Social', chat: 'Chat', streaming: 'Streaming', custom: 'Custom' };

export function groupSites(list: BlockedDomain[]): Array<{ category: BlockedDomain['category']; sites: BlockedDomain[] }> {
  return CATEGORY_ORDER.map((category) => ({ category, sites: list.filter((s) => s.category === category) })).filter((g) => g.sites.length > 0);
}

export function toggleBedtimeDay(b: Bedtime, day: number): Bedtime {
  const days = b.days.includes(day) ? b.days.filter((d) => d !== day) : [...b.days, day].sort((a, c) => a - c);
  return { ...b, days };
}

/** An empty or malformed value (a half-typed time input) changes nothing. */
export function setBedtimeTime(b: Bedtime, which: 'start' | 'end', value: string): Bedtime {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(value) ? { ...b, [which]: value } : b;
}

/** A guards patch rebuilt from the live guards: only the named guard changes. */
export const guardPatch = (live: { guards: Record<GuardId, boolean> }, id: GuardId, on: boolean): PolicyPatch => ({ guards: { ...live.guards, [id]: on } });

// ---- Site timers (Sites & Timers form) ----

export const DAY_SETS = { every: undefined, weekdays: [1, 2, 3, 4, 5], weekends: [0, 6] } as const satisfies Record<string, readonly number[] | undefined>;
export type DaySet = keyof typeof DAY_SETS;
const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];
const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export interface TimerResult { timers: SiteTimer[]; domain?: string; error?: string }

/**
 * Sets a daily limit for one site. Same rule as the Rule Bar's `set_timer` (shared `ruleActions.ts`): the
 * stricter of two overlapping timers would win, so an every-day timer replaces all of the site's timers, and
 * a timer for some days narrows the others to the rest of the week (dropping any left with no days).
 * Invalid input returns the SAME list and an error.
 */
export function setTimer(timers: SiteTimer[], input: string, minutes: number, days: DaySet): TimerResult {
  const parsed = domainSchema.safeParse(input);
  if (!parsed.success) return { timers, error: 'That is not a website address.' };
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > 1440) return { timers, domain: parsed.data, error: 'Minutes must be a whole number from 1 to 1440.' };
  const domain = parsed.data;
  const set = DAY_SETS[days];
  const newDays: readonly number[] = set ?? ALL_DAYS;
  const rest: SiteTimer[] = [];
  const kept: SiteTimer[] = [];
  for (const old of timers) {
    if (old.domain !== domain) { rest.push(old); continue; }
    const left = (old.days ?? ALL_DAYS).filter((d) => !newDays.includes(d));
    if (left.length) kept.push({ ...old, days: left });
  }
  const timer: SiteTimer = set ? { domain, dailyLimitMin: minutes, days: [...set] } : { domain, dailyLimitMin: minutes };
  return { timers: [...rest, ...kept, timer], domain };
}

export const removeTimer = (timers: SiteTimer[], domain: string): SiteTimer[] =>
  timers.some((t) => t.domain === domain) ? timers.filter((t) => t.domain !== domain) : timers;

export function describeDays(days: readonly number[] | undefined): string {
  if (!days) return 'Every day';
  const s = [...new Set(days)].sort((a, b) => a - b);
  if (s.length === 7) return 'Every day';
  if (s.join() === '1,2,3,4,5') return 'Weekdays';
  if (s.join() === '0,6') return 'Weekends';
  return s.map((d) => DAY_NAMES[d]).join(', ');
}
