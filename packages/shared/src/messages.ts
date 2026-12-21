import { z } from 'zod';
import { alertInputSchema, alertSchema } from './alerts';
import { arcadeProfileSchema } from './arcade';
import { dateKeySchema, domainSchema } from './domains';
import { policyConfigSchema } from './policy';
import { trustTrapStateSchema } from './trustTrap';

export const permissionReasonSchema = z.enum(['homework', 'ten_mins', 'finish_message', 'arcade']);
export const permissionRequestSchema = z.object({
  id: z.string(), at: z.string(), domain: domainSchema,
  reason: permissionReasonSchema, note: z.string().max(280).optional(),
  status: z.enum(['pending', 'approved', 'denied']),
});
export const systemStateSchema = z.object({
  judgeDemoMode: z.boolean(), devMode: z.boolean(), gracefulPauseUntil: z.string().nullable(),
  extensionOnline: z.boolean(), aiEngineOnline: z.boolean(), policyLocked: z.boolean(), egressCount: z.number().int().min(0),
  // Measured by the backend from the extension's heartbeat (Task 5.3). Optional so older clients still parse it.
  sync: z.object({
    appliedVersion: z.number().int(), syncMs: z.number().int().nullable(), dnrRuleCount: z.number().int().min(0), at: z.string(),
  }).optional(),
});

export const clientMsgSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('hello'), client: z.enum(['extension', 'dashboard']), policyVersion: z.number().int() }),
  z.object({ type: z.literal('heartbeat'), at: z.string(), policyVersion: z.number().int(), dnrRuleCount: z.number().int().min(0) }),
  z.object({ type: z.literal('alert'), alert: alertInputSchema, queuedAt: z.string().optional() }),
  // seconds = today's running total for the domain (not a delta), so a resent queued message is harmless.
  z.object({ type: z.literal('usage'), domain: domainSchema, dateKey: dateKeySchema, seconds: z.number().min(0).max(86400) }),
  z.object({ type: z.literal('askPermission'), domain: domainSchema, reason: permissionReasonSchema, note: z.string().max(280).optional() }),
]);
export const serverMsgSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('policy'), policy: policyConfigSchema }),
  z.object({ type: z.literal('alert'), alert: alertSchema }),
  z.object({ type: z.literal('permissionRequest'), request: permissionRequestSchema }),
  z.object({ type: z.literal('permissionDecision'), id: z.string(), approved: z.boolean(), extraMin: z.number().int().min(0).max(240), domain: domainSchema }),
  z.object({ type: z.literal('system'), state: systemStateSchema }),
  z.object({ type: z.literal('arcade'), profile: arcadeProfileSchema, trustTrap: trustTrapStateSchema.optional() }),
  // Demo reset: the extension clears its local usage and alert queue and accepts the next policy whatever its version.
  z.object({ type: z.literal('demoReset'), at: z.string() }),
]);

export type PermissionReason = z.infer<typeof permissionReasonSchema>;
export type PermissionRequest = z.infer<typeof permissionRequestSchema>;
export type SystemState = z.infer<typeof systemStateSchema>;
export type ClientMsg = z.infer<typeof clientMsgSchema>;
export type ServerMsg = z.infer<typeof serverMsgSchema>;
