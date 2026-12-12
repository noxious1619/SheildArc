import { z } from 'zod';
import { dateKeySchema, domainSchema as domain } from './domains';

const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'HH:MM 24h');
const day = z.number().int().min(0).max(6);

export const presetIdSchema = z.enum(['kid', 'teen', 'focus', 'senior']);
export const sensitivitySchema = z.enum(['strict', 'balanced']);
export const GUARD_IDS = ['imageShield', 'selfHarmShield', 'lookalikeShield', 'chatbotSupervisor', 'realityLens', 'antiDoxxing'] as const;
export const guardIdSchema = z.enum(GUARD_IDS);

export const scheduleSchema = z.object({ start: hhmm, end: hhmm, days: z.array(day) });
export const blockedDomainSchema = z.object({
  domain,
  category: z.enum(['social', 'chat', 'streaming', 'custom']),
  enabled: z.boolean(),
  schedule: scheduleSchema.optional(), // D43: blocked only inside this window
});
export const siteTimerSchema = z.object({
  domain,
  dailyLimitMin: z.number().int().min(0).max(1440),
  days: z.array(day).optional(), // D43: absent = every day
});
export const bedtimeSchema = z.object({ enabled: z.boolean(), start: hhmm, end: hhmm, days: z.array(day) });
/**
 * An approved Ask-Permission. On a blocked, scheduled or bedtime-blocked domain the block is lifted until `expiresAt`
 * (wall clock, set by the backend on approval: now + grantSeconds). On a timed domain `extraMin` is added to today's limit.
 */
export const grantSchema = z.object({
  domain, extraMin: z.number().int().min(1).max(240), dateKey: dateKeySchema,
  expiresAt: z.iso.datetime(), // UTC ISO, e.g. new Date(Date.now() + grantSeconds(10, judge) * 1000).toISOString()
});
/** Judge Demo Mode turns a grant minute into 2 s (10 min → 20 s). */
export const grantSeconds = (extraMin: number, judge: boolean) => (judge ? extraMin * 2 : extraMin * 60);
export const guardsSchema = z.object({
  imageShield: z.boolean(), selfHarmShield: z.boolean(), lookalikeShield: z.boolean(),
  chatbotSupervisor: z.boolean(), realityLens: z.boolean(), antiDoxxing: z.boolean(),
});

const policyBody = {
  preset: presetIdSchema,
  guards: guardsSchema,
  sensitivity: sensitivitySchema,
  lookalikeStrict: z.boolean(),
  shortsHider: z.boolean(),
  blockedDomains: z.array(blockedDomainSchema),
  timers: z.array(siteTimerSchema),
  bedtime: bedtimeSchema,
  grants: z.array(grantSchema),
  enableArcade: z.boolean(),
};
export const policyConfigSchema = z.object({ version: z.number().int().min(0), updatedAt: z.string(), ...policyBody });
export const policyPatchSchema = z.object(policyBody).partial();

export type PresetId = z.infer<typeof presetIdSchema>;
export type Sensitivity = z.infer<typeof sensitivitySchema>;
export type GuardId = z.infer<typeof guardIdSchema>;
export type Schedule = z.infer<typeof scheduleSchema>;
export type BlockedDomain = z.infer<typeof blockedDomainSchema>;
export type SiteTimer = z.infer<typeof siteTimerSchema>;
export type Bedtime = z.infer<typeof bedtimeSchema>;
export type Grant = z.infer<typeof grantSchema>;
export type PolicyConfig = z.infer<typeof policyConfigSchema>;
export type PolicyPatch = z.infer<typeof policyPatchSchema>;
export type PresetPolicy = Omit<PolicyConfig, 'version' | 'updatedAt'>;

const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];
const off = { enabled: false, start: '21:00', end: '07:00', days: ALL_DAYS };

// Values from the plan's preset table (D4, D9; Teen/Focus approved in decision 07).
const PRESET_VALUES: Record<PresetId, PresetPolicy> = {
  kid: {
    preset: 'kid',
    guards: { imageShield: true, selfHarmShield: true, lookalikeShield: true, chatbotSupervisor: true, realityLens: false, antiDoxxing: true },
    sensitivity: 'strict', lookalikeStrict: false, shortsHider: true,
    blockedDomains: [
      { domain: 'tiktok.com', category: 'social', enabled: true },
      { domain: 'discord.com', category: 'chat', enabled: true },
    ],
    timers: [{ domain: 'instagram.com', dailyLimitMin: 30 }],
    bedtime: { enabled: true, start: '21:00', end: '07:00', days: ALL_DAYS },
    grants: [], enableArcade: false,
  },
  teen: {
    preset: 'teen',
    guards: { imageShield: true, selfHarmShield: true, lookalikeShield: true, chatbotSupervisor: true, realityLens: true, antiDoxxing: true },
    sensitivity: 'balanced', lookalikeStrict: false, shortsHider: true,
    blockedDomains: [],
    timers: [{ domain: 'instagram.com', dailyLimitMin: 60 }],
    bedtime: { enabled: true, start: '23:00', end: '06:00', days: [0, 1, 2, 3, 4] },
    grants: [], enableArcade: false,
  },
  focus: {
    preset: 'focus',
    guards: { imageShield: true, selfHarmShield: true, lookalikeShield: true, chatbotSupervisor: false, realityLens: false, antiDoxxing: false },
    sensitivity: 'balanced', lookalikeStrict: false, shortsHider: true,
    blockedDomains: [
      { domain: 'instagram.com', category: 'social', enabled: true },
      { domain: 'netflix.com', category: 'streaming', enabled: true },
    ],
    timers: [],
    bedtime: off,
    grants: [], enableArcade: false,
  },
  senior: {
    preset: 'senior',
    guards: { imageShield: false, selfHarmShield: true, lookalikeShield: true, chatbotSupervisor: false, realityLens: true, antiDoxxing: true },
    sensitivity: 'balanced', lookalikeStrict: true, shortsHider: false,
    blockedDomains: [],
    timers: [],
    bedtime: off,
    grants: [], enableArcade: false,
  },
};

function deepFreeze<T>(o: T): T {
  if (o && typeof o === 'object' && !Object.isFrozen(o)) {
    Object.freeze(o);
    for (const v of Object.values(o)) deepFreeze(v);
  }
  return o;
}

/** Read-only presets. Shared arrays/objects inside them can never be mutated through a live policy. */
export const PRESETS: { readonly [K in PresetId]: Readonly<PresetPolicy> } = deepFreeze(PRESET_VALUES);

/** A mutable, independent copy of a preset: use this when applying a preset to the live policy. */
export function clonePreset(id: PresetId): PresetPolicy {
  return structuredClone(PRESET_VALUES[id]);
}
