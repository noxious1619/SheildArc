import { z } from 'zod';
import { DOMAIN_RE, normalizeDomain } from './domains';

const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'HH:MM 24h');
const day = z.number().int().min(0).max(6);
const domain = z.string().transform(normalizeDomain).pipe(z.string().regex(DOMAIN_RE, 'not a domain'));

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
export const grantSchema = z.object({ domain, extraMin: z.number().int().min(1).max(240), dateKey: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) });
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

/** JSON Schema of PolicyPatch, without the `$schema` key Ollama doesn't need. */
export const policyPatchJsonSchema: Record<string, unknown> = (() => {
  const { $schema: _drop, ...rest } = z.toJSONSchema(policyPatchSchema, { io: 'input' }) as Record<string, unknown>;
  return rest;
})();

const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];
const off = { enabled: false, start: '21:00', end: '07:00', days: ALL_DAYS };

// Values from the plan's preset table (D4, D9; Teen/Focus approved in decision 07).
export const PRESETS: Record<PresetId, PresetPolicy> = {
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
