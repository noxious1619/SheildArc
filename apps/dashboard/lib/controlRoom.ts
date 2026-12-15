import { dateKey, type Grant, type SiteTimer, type SystemState } from '@shieldarc/shared';
import { GUARD_LABELS } from './unlock';

export const GUARD_SUBTITLES: Record<keyof typeof GUARD_LABELS, string> = {
  imageShield: 'Blurs unsafe images before they show',
  selfHarmShield: 'Breathing screen and helplines',
  lookalikeShield: 'Warns on fake login pages',
  chatbotSupervisor: 'Grooming and secret-keeping guard',
  realityLens: 'Dark patterns and FOMO traps',
  antiDoxxing: 'Personal details and ID before sending',
};

export const PRIVACY_TEXT = 'Zero content uploaded: no raw images, chats or browsing history ever leave the laptop.';
export const AI_READY = 'On-Device AI · ready';
export const AI_OFFLINE = 'Local AI Engine Offline';
export const DEV_MODE_CONFIRM = 'Dev Mode pauses tamper alerts';
export const RESET_CONFIRM = 'Reset the demo? This returns the policy to Kid and clears alerts and requests.';
export const RULE_BAR_PLACEHOLDER = 'Type a rule: Block Instagram after 9 PM, hide YouTube Shorts, strict image blur…';

/** Every fixed label on the Control Room, so one test can check the wording rules over all of them. */
export const ALL_LABELS: string[] = [
  ...Object.values(GUARD_LABELS), ...Object.values(GUARD_SUBTITLES), PRIVACY_TEXT, AI_READY, AI_OFFLINE, DEV_MODE_CONFIRM, RESET_CONFIRM, RULE_BAR_PLACEHOLDER,
  'Live Protection Controls', 'Blocked Sites', 'Bedtime Lockout', 'Screen Time', 'Judge Demo Mode', 'Dev Mode', 'Reset Demo', 'Apply Live',
  'Block Instagram Entirely', 'Approve (+10 min)', 'Deny', 'Tamper Audit', 'Real-Time Alert Feed', 'Local LLM', 'Meme Shield · OCR + Local LLM',
];

/** The Instagram timer applies today? Then its limit plus today's grants. No timer for today → null (no limit to show). */
export function dailyLimitToday(p: { timers: SiteTimer[]; grants: Grant[] }, domain: string, now: Date): number | null {
  const timer = p.timers.find((t) => t.domain === domain && (!t.days || t.days.includes(now.getDay())));
  if (!timer) return null;
  const key = dateKey(now);
  const extra = p.grants.filter((g) => g.domain === domain && g.dateKey === key).reduce((sum, g) => sum + g.extraMin, 0);
  return timer.dailyLimitMin + extra;
}

export const minutesLeft = (limitMin: number, usedSeconds: number): number => Math.max(0, Math.floor(limitMin - usedSeconds / 60));
export const usedSeconds = (usage: Array<{ domain: string; seconds: number }>, domain: string): number => usage.find((u) => u.domain === domain)?.seconds ?? 0;

/** The measured sync time, never a made-up one. */
export function syncChipText(sync: SystemState['sync'], policyVersion: number): string {
  if (!sync) return 'Chrome sync: n/a';
  if (sync.appliedVersion !== policyVersion) return 'Chrome sync: waiting…';
  return sync.syncMs === null ? 'Chrome sync: applied' : `Chrome sync ${sync.syncMs} ms · Local`;
}

export function timeAgo(iso: string, now: number): string {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return '';
  const s = Math.max(0, Math.round((now - t) / 1000));
  if (s < 60) return 'Just now';
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}
