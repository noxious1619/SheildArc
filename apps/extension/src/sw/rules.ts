import { dateKey, isBedtime, type PolicyConfig } from '@shieldarc/shared';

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

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// Host is the domain or a subdomain, then an optional port, then the end or a path/query/fragment.
const domainRegex = (d: string) => `^https?://([^/?#@]*\\.)?${esc(d)}(:\\d+)?([/?#].*)?$`;
// The original URL goes after '#' (\0 = whole match) so the block page can return to it after approval.
const redirectTo = (ext: string, why: BlockReason, d?: string) =>
  ({ regexSubstitution: `${ext}/blocked.html?${d ? `d=${d}&` : ''}why=${why}#\\0` });

/**
 * Pure: policy + time + today's usage (seconds) → DNR rules, ids 1..N.
 * Judge Demo Mode turns minutes into seconds for limits, and a grant minute into 2 s (10 min → 20 s).
 */
export function buildRules(p: PolicyConfig, s: RuleState, ext: string): DnrRule[] {
  const today = dateKey(s.now);
  const day = s.now.getDay();
  const limitSec = (min: number) => (s.judge ? min : min * 60);
  const grantSec = (d: string) => p.grants
    .filter((g) => g.domain === d && g.dateKey === today)
    .reduce((sum, g) => sum + (s.judge ? g.extraMin * 2 : g.extraMin * 60), 0);
  const used = (d: string) => s.usage[d] ?? 0;
  const grantActive = (d: string) => used(d) < grantSec(d);

  const rules: Omit<DnrRule, 'id'>[] = [];
  const block = (d: string, why: BlockReason) => rules.push({
    priority: PRIORITY.domain,
    action: { type: 'redirect', redirect: redirectTo(ext, why, d) },
    condition: { regexFilter: domainRegex(d), resourceTypes: ['main_frame'] },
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
    if (used(t.domain) >= limitSec(t.dailyLimitMin) + grantSec(t.domain)) block(t.domain, 'timeup');
  }
  if (isBedtime(p.bedtime, s.now)) {
    rules.push({
      priority: PRIORITY.bedtime,
      action: { type: 'redirect', redirect: redirectTo(ext, 'bedtime') },
      condition: { regexFilter: '^https?://.*', excludedRequestDomains: ALWAYS_ALLOWED, resourceTypes: ['main_frame'] },
    });
    const granted = [...new Set(p.grants.filter((g) => g.dateKey === today).map((g) => g.domain))].filter(grantActive);
    for (const d of granted) rules.push({
      priority: PRIORITY.grantAllow,
      action: { type: 'allow' },
      condition: { requestDomains: [d], resourceTypes: ['main_frame'] },
    });
  }
  return rules.map((r, i) => ({ id: i + 1, ...r }));
}
