import { dateKey, grantSeconds, type Grant, type PolicyConfig, type SiteTimer, type SystemState } from '@shieldarc/shared';
import { gaugeText, timeAgo } from './controlRoom';
import { siteName } from './unlock';

export interface TimerRow { domain: string; name: string; limitSec: number; usedSec: number; leftSec: number; left: string; of: string; grantedMin: number }

const timerFor = (timers: SiteTimer[], domain: string, now: Date) => timers.find((t) => t.domain === domain && (!t.days || t.days.includes(now.getDay())));

/**
 * The timers that apply today, one row per domain, with the extension's formula (the first timer matching today wins;
 * Judge Demo Mode: a limit minute is 1 s, a grant minute 2 s), so the bars match the block page.
 */
export function timerRows(
  p: { timers: SiteTimer[]; grants: Grant[] }, usage: Array<{ domain: string; seconds: number }>, now: Date, judge: boolean,
): TimerRow[] {
  const key = dateKey(now);
  const domains = [...new Set(p.timers.map((t) => t.domain))];
  const rows: TimerRow[] = [];
  for (const domain of domains) {
    const timer = timerFor(p.timers, domain, now);
    if (!timer) continue;
    const grants = p.grants.filter((g) => g.domain === domain && g.dateKey === key);
    const grantedMin = grants.reduce((s, g) => s + g.extraMin, 0);
    const limitSec = (judge ? timer.dailyLimitMin : timer.dailyLimitMin * 60) + grants.reduce((s, g) => s + grantSeconds(g.extraMin, judge), 0);
    const usedSec = usage.find((u) => u.domain === domain)?.seconds ?? 0;
    const leftSec = Math.max(0, limitSec - usedSec);
    rows.push({ domain, name: siteName(domain), limitSec, usedSec, leftSec, ...gaugeText({ limitSec, leftSec }, judge), grantedMin });
  }
  return rows;
}

export function blocklistBadge(p: Pick<PolicyConfig, 'blockedDomains' | 'timers'>, now: Date): string {
  const blocked = p.blockedDomains.filter((b) => b.enabled).length;
  const timers = new Set(p.timers.filter((t) => timerFor(p.timers, t.domain, now) === t).map((t) => t.domain)).size;
  return `${blocked} Blocked · ${timers} Timer${timers === 1 ? '' : 's'}`;
}

const ONE_TAP = ['snapchat.com', 'x.com', 'discord.com'];
export const oneTapSuggestions = (list: PolicyConfig['blockedDomains']): string[] => ONE_TAP.filter((d) => !list.some((b) => b.domain === d));

export interface DnrStatus { tone: 'ok' | 'wait' | 'off'; chip: string; lines: string[] }

/** The Chrome DNR engine card. Every number is what the extension's heartbeat reported (measured), never a target. */
export function dnrStatus(sync: SystemState['sync'], policyVersion: number, extensionOnline: boolean, now: number): DnrStatus {
  if (!sync) return { tone: 'off', chip: 'Extension offline', lines: ['No heartbeat from the extension yet'] };
  const lines = [
    `${sync.dnrRuleCount} DNR rule${sync.dnrRuleCount === 1 ? '' : 's'} applied · policy v${sync.appliedVersion}`,
    `Last apply: ${timeAgo(sync.at, now)}`,
    'Local Manifest V3 DNR · zero content uploaded',
  ];
  if (!extensionOnline) return { tone: 'off', chip: 'Extension offline', lines };
  if (sync.appliedVersion !== policyVersion) return { tone: 'wait', chip: 'Waiting for Chrome…', lines };
  return { tone: 'ok', chip: sync.syncMs === null ? '✓ Applied' : `✓ Synced in ${sync.syncMs} ms`, lines };
}

export const SITES_LABELS = [
  'Blocked Sites & Timers', 'Sites & Timers › Domains, Bedtime & Daily Limits', 'App & Site Timers', 'Chrome DNR Engine',
  'One-tap add:', 'No timers apply today', 'Extension offline', 'Waiting for Chrome…', 'Local Manifest V3 DNR · zero content uploaded',
  'All timers', 'No timers set', 'Set timer', 'Every day', 'Weekdays', 'Weekends',
];
