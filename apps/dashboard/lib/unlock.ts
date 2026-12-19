import { KNOWN_SITES, type PolicyConfig, type PresetPolicy } from '@shieldarc/shared';

/** The labels the product uses for each guard (CLAUDE.md wording: never "VLM" or "SLM"). */
export const GUARD_LABELS = {
  imageShield: 'Image blur',
  selfHarmShield: 'Self-harm shield',
  lookalikeShield: 'Phishing banner',
  chatbotSupervisor: 'Chatbot Supervisor',
  realityLens: 'Reality Lens',
  antiDoxxing: 'Anti-doxxing',
} as const;

const GUARD_ORDER = ['imageShield', 'selfHarmShield', 'lookalikeShield', 'chatbotSupervisor', 'realityLens', 'antiDoxxing'] as const;

export const siteName = (domain: string) => Object.values(KNOWN_SITES).find((s) => s.domain === domain)?.name ?? domain;

export const guardsOnCount = (guards: PolicyConfig['guards']) => GUARD_ORDER.filter((g) => guards[g]).length;

/** What a preset does, as short chips. Everything comes from the preset data, so the cards can't drift from the backend. */
export function presetSummary(p: PresetPolicy): string[] {
  const chips: string[] = [];
  for (const g of GUARD_ORDER) {
    if (!p.guards[g]) continue;
    if (g === 'imageShield') chips.push(`${GUARD_LABELS[g]} (${p.sensitivity})`);
    else if (g === 'lookalikeShield' && p.lookalikeStrict) chips.push(`${GUARD_LABELS[g]} (strict)`);
    else chips.push(GUARD_LABELS[g]);
  }
  for (const b of p.blockedDomains) {
    if (!b.enabled) continue;
    chips.push(b.schedule ? `${siteName(b.domain)} blocked ${b.schedule.start}–${b.schedule.end}` : `${siteName(b.domain)} blocked`);
  }
  for (const t of p.timers) chips.push(`${siteName(t.domain)} ${t.dailyLimitMin}m`);
  if (p.bedtime.enabled) chips.push(`Bedtime ${p.bedtime.start}–${p.bedtime.end}`);
  if (p.shortsHider) chips.push('Shorts hidden');
  return chips;
}

/** "0:47". Null when there is nothing left to wait for (unlocked). Rounds up, so it never says 0:00 while still locked. */
export function countdown(secondsLeft: number): string | null {
  if (!(secondsLeft > 0)) return null;
  const s = Math.ceil(secondsLeft);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export function secondsUntil(iso: string, nowMs: number): number {
  const t = Date.parse(iso);
  return Number.isFinite(t) ? Math.max(0, Math.ceil((t - nowMs) / 1000)) : 0;
}

/**
 * Where to go after unlocking. Only a path on this site is honoured: it must start with a single "/",
 * so "//evil.com", "https://…", "javascript:" and backslash tricks all become "/" (no open redirect).
 * "/unlock" itself also becomes "/", so there is no loop.
 */
export function safeNext(next: string | null | undefined): string {
  if (!next || !next.startsWith('/') || next.startsWith('//')) return '/';
  if (/[\\\u0000-\u001f\u007f]/.test(next)) return '/';
  if (next === '/unlock' || next.startsWith('/unlock?') || next.startsWith('/unlock#') || next.startsWith('/unlock/')) return '/';
  return next;
}

export const shortHash = (hash: string) => (hash.length > 6 ? `${hash.slice(0, 6)}…` : hash);

export const PRESET_INFO = {
  kid: { name: 'Kid Mode', blurb: 'Maximum On-Device AI protection and strict daily boundaries' },
  teen: { name: 'Teen Mode', blurb: 'Balanced autonomy with active safety and privacy guardrails' },
  focus: { name: 'Focus Mode', blurb: 'Distraction-free browsing: the biggest time sinks are blocked' },
  senior: { name: 'Senior Mode', blurb: 'Gentle protection against scams, phishing and dark patterns' },
} as const;
