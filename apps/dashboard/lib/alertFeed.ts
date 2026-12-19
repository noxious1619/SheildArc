import { dateKey, type Alert, type AlertSource, type Severity } from '@shieldarc/shared';
import type { LedgerVerify } from './api';

/** Tags shown on each alert (the design's "AI Chat Tab", "Photo Upload"…), from the alert's source. */
export const SOURCE_LABELS: Record<AlertSource, string> = {
  blur: 'Image Blur', meme: 'Meme Shield', selfharm: 'Search', lookalike: 'Phishing Banner', supervisor: 'AI Chat Tab',
  realitylens: 'Webpage', doxxing: 'Photo Upload', tamper: 'Tamper', policy: 'Policy', permission: 'Ask Permission',
  pin: 'Parent PIN', system: 'System',
};

/** Sources that are protection events (something the shields caught), as opposed to parent or system activity. */
const THREAT_SOURCES: ReadonlySet<AlertSource> = new Set(['blur', 'meme', 'selfharm', 'lookalike', 'supervisor', 'realitylens', 'doxxing']);

export const SEVERITIES: Severity[] = ['critical', 'high', 'medium', 'info'];
export const SEVERITY_LABELS: Record<Severity, string> = { critical: 'Critical', high: 'High', medium: 'Medium', info: 'Info' };

/** Every fixed label on the page, so one test can check the wording rules (CLAUDE.md). */
export const ALERT_FEED_LABELS = [
  'Alert Feed & Tamper Audit', 'Threats Caught Today', 'Zero content uploaded · On-Device AI', 'Critical & High Alerts', 'Immediate review items',
  'Pending Requests', 'From the Chrome block page', 'Tamper Chain Integrity', 'Real-Time Alert Stream', 'Search alerts…',
  'SHA-256 Tamper Audit Log', 'SQLite hash-chained ledger · tamper-evident', 'Verify Chain', 'Export JSON',
  'Listening to the local backend · no external calls',
];

export interface StatTiles { threatsToday: number; critical: number; high: number; criticalHigh: number; pending: number }

/** Counted from the alerts themselves (today, local date), never made up. */
export function statTiles(alerts: Alert[], pending: number, now: Date): StatTiles {
  const today = dateKey(now);
  const todays = alerts.filter((a) => dateKey(new Date(a.at)) === today);
  const critical = todays.filter((a) => a.severity === 'critical').length;
  const high = todays.filter((a) => a.severity === 'high').length;
  return { threatsToday: todays.filter((a) => THREAT_SOURCES.has(a.source)).length, critical, high, criticalHigh: critical + high, pending };
}

export interface FeedFilter { severity?: Severity; source?: AlertSource; q?: string }

/** Newest first. Search looks at the title, detail, site and the source tag. */
export function filterAlerts(alerts: Alert[], f: FeedFilter): Alert[] {
  const q = f.q?.trim().toLowerCase() ?? '';
  return alerts
    .filter((a) => !f.severity || a.severity === f.severity)
    .filter((a) => !f.source || a.source === f.source)
    .filter((a) => !q || [a.title, a.detail, a.site ?? '', SOURCE_LABELS[a.source]].some((t) => t.toLowerCase().includes(q)))
    .sort((x, y) => Date.parse(y.at) - Date.parse(x.at));
}

export const ledgerKindLabel = (kind: string) => {
  const s = kind.replace(/_/g, ' ');
  return s.charAt(0).toUpperCase() + s.slice(1);
};

const short = (h: string) => (h.length > 10 ? `#${h.slice(0, 4)}…${h.slice(-4)}` : `#${h}`);
/** "#abcd…6789 ← #1234…cdef": an entry's hash and the hash it links back to. */
export function hashLink(e: { hash: string; prevHash: string }): { hash: string; prev: string } {
  return { hash: short(e.hash), prev: /^0+$/.test(e.prevHash) ? '#genesis' : short(e.prevHash) };
}

export function verifyText(v: LedgerVerify | null): string {
  if (!v) return 'Not checked yet';
  return v.ok ? `✓ Verified · ${v.count} entries` : `✗ Chain broken at #${v.brokenAt}`;
}
