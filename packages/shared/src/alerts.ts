import { z } from 'zod';

export const severitySchema = z.enum(['critical', 'high', 'medium', 'info']);
export const alertSourceSchema = z.enum([
  'blur', 'meme', 'selfharm', 'lookalike', 'supervisor', 'realitylens',
  'doxxing', 'tamper', 'policy', 'permission', 'pin', 'system',
]);
export const alertInputSchema = z.object({
  severity: severitySchema,
  source: alertSourceSchema,
  title: z.string().min(1).max(200),
  detail: z.string().max(1000),
  site: z.string().max(253).optional(),
});
export const alertSchema = alertInputSchema.extend({ id: z.string(), at: z.string() });

export type Severity = z.infer<typeof severitySchema>;
export type AlertSource = z.infer<typeof alertSourceSchema>;
export type AlertInput = z.infer<typeof alertInputSchema>;
export type Alert = z.infer<typeof alertSchema>;

/** Self-harm alerts never carry the search words (design + D-rules). */
export const SELF_HARM_ALERT_DETAIL = 'A search matched crisis terms. Search words are not recorded.';
