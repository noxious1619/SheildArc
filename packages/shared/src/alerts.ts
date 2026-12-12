import { z } from 'zod';

export const severitySchema = z.enum(['critical', 'high', 'medium', 'info']);
export const alertSourceSchema = z.enum([
  'blur', 'meme', 'selfharm', 'lookalike', 'supervisor', 'realitylens',
  'doxxing', 'tamper', 'policy', 'permission', 'pin', 'system',
]);
/** Self-harm alerts may only use these fixed texts, so the search words can never reach the backend or its log. */
export const SELF_HARM_ALERT_TITLE = 'Crisis support shown';
export const SELF_HARM_ALERT_DETAIL = 'A search matched crisis terms. Search words are not recorded.';
export const CHECK_IN_ALERT_TITLE = 'Check-in requested';
export const CHECK_IN_ALERT_DETAIL = 'Your child asked for a check-in from the support page.';
const SELF_HARM_TEXTS: ReadonlyArray<readonly [string, string]> = [
  [SELF_HARM_ALERT_TITLE, SELF_HARM_ALERT_DETAIL],
  [CHECK_IN_ALERT_TITLE, CHECK_IN_ALERT_DETAIL],
];

export const alertInputSchema = z.object({
  severity: severitySchema,
  source: alertSourceSchema,
  title: z.string().min(1).max(200),
  detail: z.string().max(1000),
  site: z.string().max(253).optional(),
}).refine(
  (a) => a.source !== 'selfharm' || SELF_HARM_TEXTS.some(([t, d]) => a.title === t && a.detail === d),
  { message: 'selfharm alerts must use the fixed privacy texts', path: ['detail'] },
);
export const alertSchema = z.intersection(alertInputSchema, z.object({ id: z.string(), at: z.string() }));

export type Severity = z.infer<typeof severitySchema>;
export type AlertSource = z.infer<typeof alertSourceSchema>;
export type AlertInput = z.infer<typeof alertInputSchema>;
export type Alert = z.infer<typeof alertSchema>;

