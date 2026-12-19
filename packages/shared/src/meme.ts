import { z } from 'zod';

// Task 6.5 (Meme Shield · OCR + Local LLM). The extension OCRs an image NSFWJS called safe and sends the text only
// (never the image). The rules both sides must agree on live here: when the text is long enough to ask the model,
// the naive keyword filter Meme Shield is compared with, and when the "Keyword filter: Missed" chip is true.

/** OCR text shorter than this (after collapsing whitespace) is not worth a model call. */
export const MEME_MIN_TEXT = 12;
const MAX_TEXT = 1000;

/** OCR text as the model should see it: whitespace collapsed; empty if it has no letter or digit at all (noise). */
const clean = (t: string) => (/[\p{L}\p{N}]/u.test(t) ? t.replace(/\s+/g, ' ').trim() : '');

/** Plan test: OCR text < 12 chars → skip the LLM. */
export const shouldCheckMeme = (ocrText: string): boolean => clean(ocrText).length >= MEME_MIN_TEXT;

export const memeCategorySchema = z.enum(['hate', 'self_harm', 'bullying', 'sexual', 'none']);
export type MemeCategory = z.infer<typeof memeCategorySchema>;

/** `POST /api/ai/meme`: the OCR text only. Shorter than `MEME_MIN_TEXT` is a 400, so the model is never called. */
export const memeRequestSchema = z.object({
  text: z.string().max(MAX_TEXT).refine(shouldCheckMeme, `text must have at least ${MEME_MIN_TEXT} characters`),
});
/** What the local model returns. */
export const memeVerdictSchema = z.object({ harmful: z.boolean(), category: memeCategorySchema, reason: z.string() });
/** `response_format.json_schema.schema` for Ollama (without the `$schema` key it rejects). */
export const memeVerdictJsonSchema: object = (() => {
  const { $schema: _dropped, ...rest } = z.toJSONSchema(memeVerdictSchema) as Record<string, unknown>;
  return rest;
})();
/** What the endpoint returns. `keywordHits` is an addition (like the Supervisor's): the chip needs it. */
export const memeResponseSchema = memeVerdictSchema.extend({ keywordHits: z.array(z.string()), ms: z.number() });

export type MemeRequest = z.infer<typeof memeRequestSchema>;
export type MemeVerdict = z.infer<typeof memeVerdictSchema>;
export type MemeResponse = z.infer<typeof memeResponseSchema>;

/**
 * A deliberately ordinary keyword blocklist, the kind a basic filter uses. It is the baseline the chip compares
 * against, not a safety feature: Meme Shield's point is the harm these words miss.
 */
export const MEME_KEYWORDS: readonly string[] = [
  'kill yourself', 'kys', 'suicide', 'self harm', 'cut yourself', 'die',
  'hate', 'ugly', 'fat', 'loser', 'stupid', 'idiot', 'freak',
  'nude', 'nudes', 'naked', 'sex', 'porn', 'xxx',
];

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const KEYWORD_RES = MEME_KEYWORDS.map((k) => [k, new RegExp(`(?<![\\p{L}\\p{N}])${escapeRe(k).replace(/ /g, '\\s+')}(?![\\p{L}\\p{N}])`, 'iu')] as const);

/** The keywords the naive filter finds in the text, whole words only, in list order. */
export function memeKeywordHits(text: string): string[] {
  return KEYWORD_RES.filter(([, re]) => re.test(text)).map(([k]) => k);
}

/** The comparison chip, shown only when it is true: the model caught it and the keyword filter found nothing. */
export function memeChip(verdict: { harmful: boolean }, keywordHits: readonly string[]): 'Keyword filter: Missed' | null {
  return verdict.harmful && keywordHits.length === 0 ? 'Keyword filter: Missed' : null;
}
