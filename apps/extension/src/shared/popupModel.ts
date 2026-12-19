// The popup's view model (Task 2.6): pure, so it's tested without Chrome.
import { GUARD_IDS, type PolicyConfig, type SystemState } from '@shieldarc/shared';
import { grantSec, limitSec } from '../sw/rules';

export type ImageRow = { src: string; ms: number; verdict: 'safe' | 'unsafe' | 'review' };
export type PopupInput = {
  policy: PolicyConfig; usageToday: Record<string, number>; now: Date; judge: boolean;
  connected: boolean; system: SystemState | null; images: readonly ImageRow[];
};
export type PopupVM = {
  presetLabel: string; guardsActive: number; guardsTotal: number;
  screenTime: { domain: string; leftMin: number; grantMin: number; frac: number } | null;
  toggles: Pick<PolicyConfig['guards'], 'realityLens' | 'imageShield' | 'chatbotSupervisor' | 'antiDoxxing'>;
  images: { name: string; ms: number; label: 'Blurred' | 'Held' | 'Safe' }[];
  avgMs: number | null; egressCount: number | null; syncMs: number | null; connected: boolean;
};

const PRESET_LABEL: Record<PolicyConfig['preset'], string> = { kid: 'Kid Mode', teen: 'Teen Mode', focus: 'Focus Mode', senior: 'Senior Mode' };
const LABEL = { unsafe: 'Blurred', review: 'Held', safe: 'Safe' } as const;

function nameOf(src: string): string {
  if (src.startsWith('data:')) return 'inline image';
  try {
    const u = new URL(src);
    return decodeURIComponent(u.pathname.split('/').filter(Boolean).pop() ?? '') || u.hostname;
  } catch { return src.slice(0, 40); }
}

export function popupModel(i: PopupInput): PopupVM {
  const { policy: p, now, judge } = i;
  // The timed site with the least time left today (the Kid preset has one: instagram.com).
  const unit = judge ? 1 : 60; // judge demo mode counts a "minute" as a second
  const left = p.timers.filter((t) => !t.days || t.days.includes(now.getDay())).map((t) => {
    const total = limitSec(t.dailyLimitMin, judge) + grantSec(p, t.domain, now, judge);
    const rem = Math.max(0, total - (i.usageToday[t.domain] ?? 0));
    return { domain: t.domain, leftMin: Math.ceil(rem / unit), grantMin: Math.round(grantSec(p, t.domain, now, judge) / unit), frac: total ? rem / total : 0 };
  }).sort((a, b) => a.leftMin - b.leftMin);
  const measured = i.images.filter((m) => m.ms > 0);
  return {
    presetLabel: PRESET_LABEL[p.preset],
    guardsActive: GUARD_IDS.filter((g) => p.guards[g]).length,
    guardsTotal: GUARD_IDS.length,
    screenTime: left[0] ?? null,
    toggles: { realityLens: p.guards.realityLens, imageShield: p.guards.imageShield, chatbotSupervisor: p.guards.chatbotSupervisor, antiDoxxing: p.guards.antiDoxxing },
    images: i.images.map((m) => ({ name: nameOf(m.src), ms: m.ms, label: LABEL[m.verdict] })),
    avgMs: measured.length ? Math.round(measured.reduce((s, m) => s + m.ms, 0) / measured.length) : null,
    egressCount: i.system ? i.system.egressCount : null, // + the extension's own internet requests: 0 by design (D22)
    syncMs: i.system?.sync?.syncMs ?? null,
    connected: i.connected,
  };
}
