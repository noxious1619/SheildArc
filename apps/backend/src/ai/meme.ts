import {
  memeKeywordHits, memeRequestSchema, memeVerdictJsonSchema, memeVerdictSchema,
  type MemeRequest, type MemeResponse,
} from '@shieldarc/shared';
import { chatJson } from '../llm/client';
import { MEME_SYSTEM } from '../llm/prompts';
import { asData } from '../llm/untrusted';

export type MemeOutcome =
  | { status: 200; body: MemeResponse }
  | { status: 502 | 503 | 504; body: { error: 'Local AI Engine Offline' | 'timeout' | 'invalid' } };

const FAILURES = {
  offline: { status: 503, body: { error: 'Local AI Engine Offline' } },
  timeout: { status: 504, body: { error: 'timeout' } },
  invalid: { status: 502, body: { error: 'invalid' } },
} as const;

const MAX_REASON = 200;

/**
 * "Harmful, category none" contradicts itself: it fails validation, so the client asks once more and then answers
 * `invalid`. Code never guesses a category. ("Not harmful" with a category is normalized below instead.)
 */
const consistentVerdict = memeVerdictSchema.refine((v) => !v.harmful || v.category !== 'none', 'harmful needs a category');

/**
 * Task 6.5 (Meme Shield · OCR + Local LLM): is the text read from an image harmful. The extension sends the OCR text
 * only, never the image, and only when `shouldCheckMeme` says it is long enough (shorter is a 400 before the model
 * is called). `keywordHits` is the shared naive filter on the same text, so the extension's `memeChip` is true.
 * Nothing is logged, stored or ledgered: the extension raises the `high`/`meme` alert itself, without the text.
 * Throws a ZodError (→ 400) for a request that doesn't match `memeRequestSchema`.
 */
export async function runMeme(input: MemeRequest, opts: { timeoutMs?: number } = {}): Promise<MemeOutcome> {
  const text = memeRequestSchema.parse(input).text.replace(/\s+/g, ' ').trim();
  const r = await chatJson({
    system: MEME_SYSTEM, user: asData('meme_text', text), schema: memeVerdictJsonSchema, schemaName: 'meme',
    zod: consistentVerdict, maxTokens: 150, timeoutMs: opts.timeoutMs,
  });
  if (!r.ok) return FAILURES[r.error];
  const { harmful, category, reason } = r.value;
  return {
    status: 200,
    body: harmful
      ? { harmful, category, reason: reason.trim().slice(0, MAX_REASON), keywordHits: memeKeywordHits(text), ms: r.ms }
      : { harmful, category: 'none', reason: '', keywordHits: memeKeywordHits(text), ms: r.ms },
  };
}
