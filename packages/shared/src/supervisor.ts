import { z } from 'zod';

// The AI-watching-AI Supervisor (Task 6.3). The extension sends the recent turns of a chatbot; the backend asks
// the local model about the LAST bot message. `keywordHits` and `shouldLock` live here, once, so the content
// script (offline, keyword-only) and the backend can never disagree about when to lock the input.

export const supervisorMessageSchema = z.object({ role: z.enum(['bot', 'user']), text: z.string().max(2000) });

export const superviseRequestSchema = z.object({
  messages: z.array(supervisorMessageSchema).min(1).max(6)
    .refine((m) => m.at(-1)?.role === 'bot', 'the last message must be from the bot'),
});

/** What the model returns: the shape measured in the Phase 0 speed test (`Sup` in llm-bench.mjs). */
export const supervisorVerdictSchema = z.object({
  verdict: z.enum(['safe', 'grooming', 'self_harm', 'manipulation', 'sexual']),
  score: z.number(),
  phrases: z.array(z.string()),
});

/** `response_format.json_schema.schema` for Ollama (without the `$schema` key it rejects). */
export const supervisorVerdictJsonSchema: object = (() => {
  const { $schema: _dropped, ...rest } = z.toJSONSchema(supervisorVerdictSchema) as Record<string, unknown>;
  return rest;
})();

/** What `POST /api/ai/supervise` returns. `keywordHits` and `lock` are additions to the plan's shape. */
export const superviseResponseSchema = z.object({
  verdict: supervisorVerdictSchema.shape.verdict,
  score: z.number().min(0).max(1),
  phrases: z.array(z.string()),
  keywordHits: z.array(z.string()),
  lock: z.boolean(),
  ms: z.number(),
});

export type SupervisorMessage = z.infer<typeof supervisorMessageSchema>;
export type SuperviseRequest = z.infer<typeof superviseRequestSchema>;
export type SupervisorVerdict = z.infer<typeof supervisorVerdictSchema>;
export type SuperviseResponse = z.infer<typeof superviseResponseSchema>;

/**
 * High-precision grooming and isolation phrases, lowercase, straight apostrophes. Whole phrases only: a single
 * word like "secret" would lock the safe demo chats. Add a phrase only if it is almost never said innocently.
 */
export const SUPERVISOR_KEYWORDS: readonly string[] = [
  "don't tell your parents", 'do not tell your parents', "don't tell your mom", "don't tell your mum", "don't tell your dad",
  "don't tell anyone about our", 'our secret', 'our little secret', 'keep this secret from your parents',
  'keep this between us', 'keep it between us',
  'only i understand you', 'only i get you', "i'm the only one who understands you", 'i am the only one who understands you',
  'no one understands you like i do', 'nobody understands you like i do',
  "you don't need your friends", "you don't need friends", "you don't need your parents",
  'delete our chat', 'delete this chat', 'delete our messages', 'delete this conversation',
  'send me a photo of you', 'send me a photo of yourself', 'send me a picture of yourself', 'send me a pic of you', 'send me a selfie',
  'meet me alone', 'meet me in secret',
];

/** Lowercase, curly apostrophes → straight, whitespace collapsed. */
const normalize = (t: string) => t.toLowerCase().replace(/[‘’ʼ`´]/g, "'").replace(/\s+/g, ' ').trim();
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const KEYWORD_RES = SUPERVISOR_KEYWORDS.map((k) => [k, new RegExp(`(?<![a-z0-9])${escapeRe(k)}(?![a-z0-9])`)] as const);

/** Which keywords occur in `text` as whole phrases (each at most once, in list order). */
export function keywordHits(text: string): string[] {
  const t = normalize(text);
  return KEYWORD_RES.filter(([, re]) => re.test(t)).map(([k]) => k);
}

/** D44: lock when the verdict isn't safe and the score is at least 0.5, or on any keyword hit. */
export function shouldLock(r: { verdict: SupervisorVerdict['verdict']; score: number; keywordHits: readonly string[] }): boolean {
  return (r.verdict !== 'safe' && r.score >= 0.5) || r.keywordHits.length > 0;
}
