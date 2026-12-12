import { dateKey, grantSeconds, isBedtime, matchesDomain, type PolicyConfig } from '@shieldarc/shared';

/** The subset of chrome.declarativeNetRequest.Rule we build (plain strings, so it stays testable without `chrome`). */
export interface DnrRule {
  id: number;
  priority: number;
  action: { type: 'redirect' | 'allow'; redirect?: { regexSubstitution: string } };
  condition: { regexFilter?: string; requestDomains?: string[]; excludedRequestDomains?: string[]; resourceTypes: ['main_frame'] };
}
export interface RuleState { now: Date; usage: Record<string, number>; judge: boolean }
export type BlockReason = 'blocked' | 'scheduled' | 'timeup' | 'bedtime';

const PRIORITY = { domain: 1, bedtime: 2, grantAllow: 3 } as const;
// Bedtime never blocks the dashboard, backend or sandbox (subdomains of these are excluded too).
const ALWAYS_ALLOWED = ['localhost', '127.0.0.1'];

// Matching is by requestDomains (Chrome's canonical host: subdomains, userinfo and trailing dots handled by Chrome).
// The regex only captures the whole URL as \0 for the substitution.
const ANY_HTTP = '^https?://.*';
// The original URL goes after '#' (\0 = whole match) so the block page can return to it after approval.
const redirectTo = (ext: string, why: BlockReason, d?: string) =>
  ({ regexSubstitution: `${ext}/blocked.html?${d ? `d=${d}&` : ''}why=${why}#\\0` });

const todaysGrants = (p: PolicyConfig, now: Date) => p.grants.filter((g) => g.dateKey === dateKey(now));

/** Judge Demo Mode: limit minutes become seconds; a grant minute becomes 2 s (10 min → 20 s). */
export const limitSec = (min: number, judge: boolean) => (judge ? min : min * 60);
/** Extra seconds today's grants add to a timer (usage-based). */
export const grantSec = (p: PolicyConfig, d: string, now: Date, judge: boolean) => todaysGrants(p, now)
  .filter((g) => g.domain === d).reduce((sum, g) => sum + grantSeconds(g.extraMin, judge), 0);

/** Earliest still-future grant expiry (ms), so rules are rebuilt the moment a lifted block returns. */
export function nextGrantExpiry(p: PolicyConfig, now: Date): number | null {
  const t = todaysGrants(p, now).map((g) => Date.parse(g.expiresAt)).filter((x) => x > now.getTime());
  return t.length ? Math.min(...t) : null;
}

/**
 * Pure: policy + time + today's usage (seconds) → DNR rules, ids 1..N.
 * Judge Demo Mode turns minutes into seconds for limits, and a grant minute into 2 s (10 min → 20 s).
 */
export function buildRules(p: PolicyConfig, s: RuleState, ext: string): DnrRule[] {
  const day = s.now.getDay();
  const grants = todaysGrants(p, s.now);
  const used = (d: string) => s.usage[d] ?? 0;
  // A grant lifts a hard block (blocked, scheduled, bedtime) by wall clock: usage is only counted on timed domains.
  const grantActive = (d: string) => grants.some((g) => g.domain === d && Date.parse(g.expiresAt) > s.now.getTime());

  const rules: Omit<DnrRule, 'id'>[] = [];
  const block = (d: string, why: BlockReason) => rules.push({
    priority: PRIORITY.domain,
    action: { type: 'redirect', redirect: redirectTo(ext, why, d) },
    condition: { regexFilter: ANY_HTTP, requestDomains: [d], resourceTypes: ['main_frame'] },
  });

  const blocked = new Set<string>();
  for (const b of p.blockedDomains) {
    if (!b.enabled || grantActive(b.domain)) continue;
    if (b.schedule && !isBedtime(b.schedule, s.now)) continue;
    block(b.domain, b.schedule ? 'scheduled' : 'blocked');
    blocked.add(b.domain);
  }
  for (const t of p.timers) {
    if (blocked.has(t.domain) || (t.days && !t.days.includes(day))) continue;
    if (used(t.domain) >= limitSec(t.dailyLimitMin, s.judge) + grantSec(p, t.domain, s.now, s.judge)) block(t.domain, 'timeup');
  }
  if (isBedtime(p.bedtime, s.now)) {
    rules.push({
      priority: PRIORITY.bedtime,
      action: { type: 'redirect', redirect: redirectTo(ext, 'bedtime') },
      condition: { regexFilter: ANY_HTTP, excludedRequestDomains: ALWAYS_ALLOWED, resourceTypes: ['main_frame'] },
    });
    const granted = [...new Set(grants.map((g) => g.domain))].filter(grantActive);
    for (const d of granted) rules.push({
      priority: PRIORITY.grantAllow,
      action: { type: 'allow' },
      condition: { requestDomains: [d], resourceTypes: ['main_frame'] },
    });
  }
  return rules.map((r, i) => ({ id: i + 1, ...r }));
}

/** Where DNR would send this URL (highest-priority matching rule), so tabs that are already open can be moved too. */
export function redirectFor(url: string, rules: DnrRule[]): string | null {
  if (!/^https?:/.test(url)) return null;
  const host = new URL(url).hostname;
  const top = rules
    .filter((r) => (!r.condition.requestDomains || r.condition.requestDomains.some((d) => matchesDomain(host, d)))
      && !r.condition.excludedRequestDomains?.some((d) => matchesDomain(host, d)))
    .sort((a, b) => b.priority - a.priority)[0];
  return top?.action.redirect ? top.action.redirect.regexSubstitution.replace('\\0', () => url) : null;
}
