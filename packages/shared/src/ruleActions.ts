import { z } from 'zod';
import { DOMAIN_RE, normalizeDomain } from './domains';
import {
  GUARD_IDS, guardIdSchema,
  type BlockedDomain, type GuardId, type PolicyConfig, type PolicyPatch, type Sensitivity, type SiteTimer,
} from './policy';

// D42: the model never writes the patch. It returns a list of actions (this schema is the one measured at
// 6/7 in the Phase 0 speed test, docs/plans/speedtest/llm-bench.mjs), and `actionsToPatch` builds the patch.

const day = z.number().int().min(0).max(6);

export const ruleActionSchema = z.object({
  action: z.enum(['block_site', 'unblock_site', 'time_limit', 'block_during', 'guard_on', 'guard_off', 'set_blur_strict', 'set_blur_balanced', 'hide_shorts', 'show_shorts', 'set_bedtime', 'unsupported']),
  site: z.string().optional(),
  guard: guardIdSchema.optional(),
  minutes: z.number().int().optional(),
  start: z.string().optional(),
  end: z.string().optional(),
  days: z.array(day).optional(),
  note: z.string().optional(),
});
export const ruleActionsSchema = z.object({ actions: z.array(ruleActionSchema) });

export type RuleAction = z.infer<typeof ruleActionSchema>;
export type RuleActions = z.infer<typeof ruleActionsSchema>;

/** What to send Ollama as `response_format.json_schema.schema` (without the `$schema` key it rejects). */
export const ruleActionsJsonSchema: object = (() => {
  const { $schema: _dropped, ...rest } = z.toJSONSchema(ruleActionsSchema) as Record<string, unknown>;
  return rest;
})();

export interface KnownSite { domain: string; category: BlockedDomain['category']; name: string }

/** Names a parent says → the domain and category we store. Every domain the four presets block is here. */
export const KNOWN_SITES: Readonly<Record<string, KnownSite>> = Object.freeze({
  instagram: { domain: 'instagram.com', category: 'social', name: 'Instagram' },
  tiktok: { domain: 'tiktok.com', category: 'social', name: 'TikTok' },
  youtube: { domain: 'youtube.com', category: 'streaming', name: 'YouTube' },
  discord: { domain: 'discord.com', category: 'chat', name: 'Discord' },
  snapchat: { domain: 'snapchat.com', category: 'social', name: 'Snapchat' },
  facebook: { domain: 'facebook.com', category: 'social', name: 'Facebook' },
  x: { domain: 'x.com', category: 'social', name: 'X' },
  twitter: { domain: 'x.com', category: 'social', name: 'X' },
  reddit: { domain: 'reddit.com', category: 'social', name: 'Reddit' },
  whatsapp: { domain: 'whatsapp.com', category: 'chat', name: 'WhatsApp' },
  telegram: { domain: 'telegram.org', category: 'chat', name: 'Telegram' },
  netflix: { domain: 'netflix.com', category: 'streaming', name: 'Netflix' },
  twitch: { domain: 'twitch.tv', category: 'streaming', name: 'Twitch' },
  roblox: { domain: 'roblox.com', category: 'custom', name: 'Roblox' },
});
const KNOWN_BY_DOMAIN = new Map(Object.values(KNOWN_SITES).map((s) => [s.domain, s]));

export interface RuleBarResult { patch: PolicyPatch; summary: string[]; unsupported: string[]; warnings: string[] }

const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];
const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MON_FIRST = [1, 2, 3, 4, 5, 6, 0];
const GUARD_NAMES: Record<GuardId, string> = {
  imageShield: 'Image Shield', selfHarmShield: 'Self-Harm Shield', lookalikeShield: 'Lookalike Shield',
  chatbotSupervisor: 'Chatbot Supervisor', realityLens: 'Reality Lens', antiDoxxing: 'Anti-Doxxing',
};
/**
 * What a parent may say for each guard. A `guard_off` goes through only if the request names that guard,
 * or turns off every guard ("turn off all the guards"). Same idea as site naming (#12 review): the model
 * can't drop a protection the parent never mentioned.
 */
const GUARD_WORDS: Record<GuardId, RegExp> = {
  imageShield: /\b(image|images|blur|blurring|picture|pictures|photo|photos|nsfw)\b/,
  selfHarmShield: /\b(self[\s-]?harm|crisis|suicide)\b/,
  lookalikeShield: /\b(look[\s-]?alike|phishing|fake (?:site|sites|login)|scam)\b/,
  chatbotSupervisor: /\b(supervisor|chat\s?bots?|ai chats?|companion)\b/,
  realityLens: /\b(reality lens|dark[\s-]?patterns?)\b/,
  antiDoxxing: /\b(anti[\s-]?dox+ing|dox+ing|personal (?:info|information|details))\b/,
};
const ALL_GUARDS_OFF = /\b(?:turn(?:ed|ing)?|switch(?:ed|ing)?)\s+off\s+(?:all|every|everything)\b|\bdisable\s+(?:all|every|everything)\b|\b(?:all|every)\s+(?:the\s+)?(?:guards|shields|protections?)\s+off\b/;

/** Words that make removing blocks or guards a deliberate request (Review Focus #4). */
const EXPLICIT = /\b(turn(?:ed|ing)?\s+(?:\w+\s+){0,3}off|switch(?:ed|ing)?\s+(?:\w+\s+){0,3}off|disable|unblock\s+(?:all|everything)|remove\s+(?:all|every|everything)|allow\s+(?:all|everything)|clear\s+(?:all|every))\b/;

const VERB: Record<string, string> = { block_site: 'block', block_during: 'block', unblock_site: 'unblock', time_limit: 'limit' };

/** "9:00" → "09:00". Anything that isn't a time of day → null. */
function normTime(t: string | undefined): string | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(t?.trim() ?? '');
  if (!m || Number(m[1]) > 23 || Number(m[2]) > 59) return null;
  return `${m[1]!.padStart(2, '0')}:${m[2]}`;
}

/** Sorted, deduplicated, valid days. Absent or empty → undefined (the caller decides the default). */
function normDays(days: number[] | undefined): number[] | undefined {
  const ok = [...new Set((days ?? []).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort((a, b) => a - b);
  return ok.length ? ok : undefined;
}

const describeDays = (days: number[] | undefined) =>
  !days || days.length === 7 ? 'every day' : `on ${MON_FIRST.filter((d) => days.includes(d)).map((d) => DAY_NAMES[d]).join(', ')}`;

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

interface Site { domain: string; category: BlockedDomain['category']; name: string }

/** Other domains a parent may write for a known site: "twitter.com" counts for X. */
const EXTRA_DOMAINS: Record<string, string[]> = { 'x.com': ['twitter.com'] };
/** "unblock all" names every site on the block list without listing them. */
const UNBLOCK_ALL = /\b(?:unblock|remove|clear|allow)\s+(?:all|every|everything)\b/;

/** A whole word: not part of a longer word or a hyphenated one ("x-rated" is not X). */
const wholeWord = (w: string) => new RegExp(`(?<![a-z0-9-])${escapeRe(w)}(?![a-z0-9-])`);
/** A whole domain: "notgaming.com" and "gaming.com.au" don't count for gaming.com. */
const writtenDomain = (d: string) => new RegExp(`(?<![a-z0-9.-])(?:www\\.)?${escapeRe(d)}(?!\\.?[a-z0-9-])`);

type SiteLookup = { site: Site } | { unnamed: Site } | { unknown: true };

/**
 * A site is only accepted if the parent named it. A known site (KNOWN_SITES) counts when any of its
 * aliases or its domain appears in `text` as a whole word. Any other site counts when its full domain
 * is written there; a bare label such as "gaming" never does (the Phase 0 `gaming.com` miss).
 *
 * Stricter than the original Task 6.2 spec, which accepted every known site without looking at the text.
 * The 15 Dec eval showed why: on "Allow Physics videos but block gaming videos during study hours" the
 * model invented `time_limit youtube.com 60`, and it passed because "youtube" is a known alias.
 * `unnamed` is a known site the text never mentions: the caller ignores the action and says so.
 */
function resolveSite(raw: string | undefined, text: string): SiteLookup {
  const s = raw?.trim().toLowerCase();
  if (!s) return { unknown: true };
  const d = normalizeDomain(s);
  const lowered = text.toLowerCase();
  const known = (Object.hasOwn(KNOWN_SITES, s) ? KNOWN_SITES[s] : undefined) ?? KNOWN_BY_DOMAIN.get(d);
  if (known) {
    const aliases = Object.entries(KNOWN_SITES).filter(([, v]) => v.domain === known.domain).map(([k]) => k);
    const domains = [known.domain, ...(EXTRA_DOMAINS[known.domain] ?? [])];
    // A bare lowercase "x" is ordinary text ("6 x 30 min"): only a capital X counts for it (#12 review).
    const named = aliases.some((a) => (a === 'x' ? /(?<![A-Za-z0-9-])X(?![A-Za-z0-9-])/.test(text) : wholeWord(a).test(lowered)))
      || domains.some((x) => writtenDomain(x).test(lowered));
    return named ? { site: known } : { unnamed: known };
  }
  if (!DOMAIN_RE.test(d)) return { unknown: true };
  return writtenDomain(d).test(lowered) ? { site: { domain: d, category: 'custom', name: d } } : { unknown: true };
}

/** Stable JSON, so two objects with the same content compare equal whatever their key order. */
function canon(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canon).join(',')}]`;
  if (v && typeof v === 'object') {
    return `{${Object.entries(v).filter(([, x]) => x !== undefined).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, x]) => `${JSON.stringify(k)}:${canon(x)}`).join(',')}}`;
  }
  return JSON.stringify(v);
}

interface State {
  guards: PolicyConfig['guards']; sensitivity: Sensitivity; shortsHider: boolean;
  blockedDomains: BlockedDomain[]; timers: SiteTimer[]; bedtime: PolicyConfig['bedtime'];
}
const KEYS = ['guards', 'sensitivity', 'shortsHider', 'blockedDomains', 'timers', 'bedtime'] as const;

function upsert<T extends { domain: string }>(list: T[], entry: T): void {
  const i = list.findIndex((e) => e.domain === entry.domain);
  if (i >= 0) list[i] = entry; else list.push(entry);
}

/**
 * Sets a timer without overlapping the domain's other timers (#12 review). The extension applies every
 * timer whose days include today and the stricter one wins, so two timers on one day would silently
 * cancel the looser limit. An every-day timer replaces all of the domain's timers; a timer for some days
 * narrows the others to the rest of the week, and a timer left with no days is removed.
 * Returns the domain's other timers that stay, for the summary.
 */
function setTimer(timers: SiteTimer[], t: SiteTimer): SiteTimer[] {
  const newDays = t.days ?? ALL_DAYS;
  const kept: SiteTimer[] = [];
  const rest: SiteTimer[] = [];
  for (const old of timers) {
    if (old.domain !== t.domain) { rest.push(old); continue; }
    const left = (old.days ?? ALL_DAYS).filter((d) => !newDays.includes(d));
    if (left.length) kept.push({ ...old, days: left });
  }
  timers.splice(0, timers.length, ...rest, ...kept, t);
  return kept;
}

/**
 * Pure. Turns the model's actions into a patch for `PATCH /api/policy`, never applying anything itself.
 * The lists are rebuilt from `current`, changing only the entries the actions name.
 */
export function actionsToPatch(current: PolicyConfig, actions: RuleAction[], text: string): RuleBarResult {
  const s: State = structuredClone({
    guards: current.guards, sensitivity: current.sensitivity, shortsHider: current.shortsHider,
    blockedDomains: current.blockedDomains, timers: current.timers, bedtime: current.bedtime,
  });
  const summary: string[] = [];
  const unsupported: string[] = [];
  const warnings: string[] = [];

  /** The time pair of an action, or null after a warning. */
  const times = (a: RuleAction): { start: string; end: string } | null => {
    const start = normTime(a.start);
    const end = normTime(a.end);
    if (start && end) return { start, end };
    warnings.push(`Skipped: "${!start ? (a.start ?? '') : (a.end ?? '')}" isn't a time of day (use HH:MM).`);
    return null;
  };

  /** Applies one action. Returns the summary line, and what to say if it changed nothing. */
  const apply = (a: RuleAction): { line: string; same: string } | null => {
    switch (a.action) {
      case 'block_site': case 'unblock_site': case 'block_during': case 'time_limit': {
        const found = resolveSite(a.site, text);
        let site: Site | undefined;
        if ('site' in found) site = found.site;
        else if ('unnamed' in found && a.action === 'unblock_site' && UNBLOCK_ALL.test(text.toLowerCase())
          && s.blockedDomains.some((b) => b.domain === found.unnamed.domain)) site = found.unnamed;
        if (!site) {
          if ('unnamed' in found) unsupported.push(`Ignored a change for ${found.unnamed.name}: the request didn't mention it`);
          else if (!a.site?.trim()) warnings.push('Skipped an action with no site.');
          else unsupported.push(`Can't ${VERB[a.action]} '${a.site.trim()}': only whole sites you name can be blocked`);
          return null;
        }
        const existing = s.blockedDomains.find((b) => b.domain === site.domain);
        if (a.action === 'block_site') {
          upsert(s.blockedDomains, { domain: site.domain, category: existing?.category ?? site.category, enabled: true });
          return { line: `${site.name} blocked at all times`, same: `${site.domain} is already blocked at all times` };
        }
        if (a.action === 'unblock_site') {
          if (!existing) { warnings.push(`${site.domain} isn't on the block list`); return null; }
          const { schedule, ...rest } = existing;
          upsert(s.blockedDomains, { ...rest, enabled: false, ...(schedule ? { schedule } : {}) });
          return { line: `${site.name} unblocked`, same: `${site.domain} is already unblocked` };
        }
        if (a.action === 'block_during') {
          const t = times(a);
          if (!t) return null;
          const days = normDays(a.days) ?? ALL_DAYS;
          upsert(s.blockedDomains, { domain: site.domain, category: existing?.category ?? site.category, enabled: true, schedule: { ...t, days } });
          return { line: `${site.name} blocked ${t.start}–${t.end} ${describeDays(days)}`, same: `${site.name} is already blocked ${t.start}–${t.end} ${describeDays(days)}` };
        }
        const minutes = a.minutes;
        if (minutes === undefined || !Number.isInteger(minutes) || minutes < 0 || minutes > 1440) {
          warnings.push(`Skipped the time limit for ${site.domain}: it needs a number of minutes (0–1440).`);
          return null;
        }
        const days = normDays(a.days);
        const kept = setTimer(s.timers, { domain: site.domain, dailyLimitMin: minutes, ...(days ? { days } : {}) });
        const stays = kept.map((t) => `; ${t.dailyLimitMin} min stays ${describeDays(t.days)}`).join('');
        return { line: `${site.name} limited to ${minutes} min ${describeDays(days)}${stays}`, same: `${site.name} is already limited to ${minutes} min ${describeDays(days)}` };
      }
      case 'guard_on': case 'guard_off': {
        const g = guardIdSchema.safeParse(a.guard);
        if (!g.success) { warnings.push(`Skipped ${a.action}: it needs one of ${GUARD_IDS.join(', ')}.`); return null; }
        const on = a.action === 'guard_on';
        const lower = text.toLowerCase();
        if (!on && !GUARD_WORDS[g.data].test(lower) && !ALL_GUARDS_OFF.test(lower)) {
          unsupported.push(`Ignored turning off ${GUARD_NAMES[g.data]}: the request didn't ask for it`);
          return null;
        }
        s.guards[g.data] = on;
        return { line: `${GUARD_NAMES[g.data]} turned ${on ? 'on' : 'off'}`, same: `${GUARD_NAMES[g.data]} is already ${on ? 'on' : 'off'}` };
      }
      case 'set_blur_strict':
        s.sensitivity = 'strict';
        s.guards.imageShield = true;
        return { line: 'Image blur set to strict (Image Shield on)', same: 'Image blur is already strict' };
      case 'set_blur_balanced':
        s.sensitivity = 'balanced';
        return { line: 'Image blur set to balanced', same: 'Image blur is already balanced' };
      case 'hide_shorts': case 'show_shorts': {
        const hide = a.action === 'hide_shorts';
        s.shortsHider = hide;
        return { line: `YouTube Shorts ${hide ? 'hidden' : 'shown'}`, same: `YouTube Shorts are already ${hide ? 'hidden' : 'shown'}` };
      }
      case 'set_bedtime': {
        const t = times(a);
        if (!t) return null;
        const days = normDays(a.days) ?? ALL_DAYS;
        s.bedtime = { enabled: true, ...t, days };
        return { line: `Bedtime ${t.start}–${t.end} ${describeDays(days)}`, same: `Bedtime is already ${t.start}–${t.end} ${describeDays(days)}` };
      }
      case 'unsupported':
        unsupported.push(a.note?.trim() || "That request can't be done with the Rule Bar");
        return null;
    }
  };

  for (const a of actions) {
    const before = canon(s);
    const r = apply(a);
    if (!r) continue;
    if (canon(s) === before) warnings.push(r.same); else summary.push(r.line);
  }

  // Review Focus #4: valid JSON that does the wrong thing. Never drop protection unless the parent said so.
  const explicit = EXPLICIT.test(text.toLowerCase());
  const refusals: string[] = [];
  const guardsOff = GUARD_IDS.filter((g) => current.guards[g] && !s.guards[g]).length;
  if (guardsOff > 2 && !explicit) {
    refusals.push(`This would turn off ${guardsOff} guards at once, so nothing was applied. Say "turn off" for each one if that is what you want.`);
  }
  if (current.blockedDomains.some((b) => b.enabled) && !s.blockedDomains.some((b) => b.enabled) && !explicit) {
    refusals.push('This would remove every block, so nothing was applied. Say "unblock all" if that is what you want.');
  }
  if (refusals.length) return { patch: {}, summary: [], unsupported, warnings: [...warnings, ...refusals] };

  const patch: Record<string, unknown> = {};
  for (const k of KEYS) if (canon(s[k]) !== canon(current[k])) patch[k] = s[k];
  return { patch: patch as PolicyPatch, summary, unsupported, warnings };
}
