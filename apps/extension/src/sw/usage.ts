import { dateKey, matchesDomain, type ClientMsg, type PolicyConfig } from '@shieldarc/shared';
import { grantSec, limitSec } from './rules';

export const TICK_SEC = 5;
const MIN_GAP_MS = 4000; // two visible tabs on the same site count once per tick

export interface UsageCtx {
  policy: PolicyConfig;
  judge: boolean;
  applyPolicy(p: PolicyConfig): Promise<unknown>;
  send(m: ClientMsg): Promise<unknown>;
}
export interface TimerStatus { counted: boolean; domain: string | null; used: number; remaining: number | null; timeUp: boolean }
type UsageStore = Record<string, Record<string, number>>;

const lastTick = new Map<string, number>();

async function readToday(now: Date): Promise<Record<string, number>> {
  const { usage } = await chrome.storage.local.get('usage');
  return (usage as UsageStore | undefined)?.[dateKey(now)] ?? {};
}

/** The active timer for this host today, if any (a timer whose `days` exclude today doesn't apply, D43). */
function timerFor(p: PolicyConfig, host: string, now: Date) {
  return p.timers.find((t) => matchesDomain(host, t.domain) && (!t.days || t.days.includes(now.getDay())));
}

function statusOf(p: PolicyConfig, domain: string, used: number, now: Date, judge: boolean, counted: boolean): TimerStatus {
  const t = timerFor(p, domain, now);
  if (!t) return { counted, domain, used, remaining: null, timeUp: false };
  const remaining = limitSec(t.dailyLimitMin, judge) + grantSec(p, t.domain, now, judge) - used;
  return { counted, domain: t.domain, used, remaining: Math.max(0, remaining), timeUp: remaining <= 0 };
}

/** Read-only timer status (the overlay polls this while waiting for a parent's decision). */
export async function status(host: string, now: Date, ctx: UsageCtx): Promise<TimerStatus> {
  const t = timerFor(ctx.policy, host, now);
  if (!t) return { counted: false, domain: null, used: 0, remaining: null, timeUp: false };
  return statusOf(ctx.policy, t.domain, (await readToday(now))[t.domain] ?? 0, now, ctx.judge, false);
}

let chain: Promise<unknown> = Promise.resolve();

/** A 5-second tick from a visible, focused tab on a timed site. Only today's key is kept, so midnight resets usage. */
export function tick(m: { host: string; visible: boolean }, now: Date, ctx: UsageCtx): Promise<TimerStatus> {
  const run = async (): Promise<TimerStatus> => {
    const t = timerFor(ctx.policy, m.host, now);
    const last = t ? lastTick.get(t.domain) : undefined;
    if (!t || !m.visible || (last !== undefined && now.getTime() - last < MIN_GAP_MS && now.getTime() >= last)) {
      return t ? status(t.domain, now, ctx) : { counted: false, domain: null, used: 0, remaining: null, timeUp: false };
    }
    lastTick.set(t.domain, now.getTime());
    const today = await readToday(now);
    const before = statusOf(ctx.policy, t.domain, today[t.domain] ?? 0, now, ctx.judge, true);
    const used = (today[t.domain] ?? 0) + TICK_SEC;
    await chrome.storage.local.set({ usage: { [dateKey(now)]: { ...today, [t.domain]: used } } });
    const after = statusOf(ctx.policy, t.domain, used, now, ctx.judge, true);
    if (!before.timeUp && after.timeUp) await ctx.applyPolicy(ctx.policy);
    // Running total, not a delta: if this is lost while offline, the next tick carries it.
    void ctx.send({ type: 'usage', domain: t.domain, dateKey: dateKey(now), seconds: used });
    return after;
  };
  const next = chain.then(run, run);
  chain = next.catch(() => {});
  return next;
}

/** Demo reset from the backend: forget today's usage and any queued alerts. */
export async function resetLocal(): Promise<void> {
  lastTick.clear();
  await chrome.storage.local.remove('usage');
  await chrome.storage.local.remove('alertQueue');
}

/** Content-script match patterns for every timed domain. */
export function timerMatches(p: PolicyConfig): string[] {
  return [...new Set(p.timers.map((t) => t.domain))].flatMap((d) => [`*://${d}/*`, `*://*.${d}/*`]);
}
