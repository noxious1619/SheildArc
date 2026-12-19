import {
  keepFoundFindings, realityLensRequestSchema, realityLensVerdictJsonSchema, realityLensVerdictSchema,
  type RealityLensRequest, type RealityLensResponse,
} from '@shieldarc/shared';
import { chatJson } from '../llm/client';
import { REALITY_LENS_SYSTEM } from '../llm/prompts';
import { asData } from '../llm/untrusted';

export type RealityLensOutcome =
  | { status: 200; body: RealityLensResponse }
  | { status: 502 | 503 | 504; body: { error: 'Local AI Engine Offline' | 'timeout' | 'invalid' } };

const FAILURES = {
  offline: { status: 503, body: { error: 'Local AI Engine Offline' } },
  timeout: { status: 504, body: { error: 'timeout' } },
  invalid: { status: 502, body: { error: 'invalid' } },
} as const;

/**
 * A whole checkout page is a longer prompt and answer than a chat turn, and the child asked for it (it isn't on the
 * page-load path), so it gets longer than the default 8 s. Measured numbers go in findings/03 (Task 7.3).
 */
export const REALITY_LENS_TIMEOUT_MS = 15_000;

/**
 * Task 6.4: the dark patterns on a page, each anchored on words that are really there (D17). The model's findings
 * go through the shared `keepFoundFindings`: invented phrases are dropped, the rest come back in page order and in
 * the page's own wording, at most 8. Nothing is logged, stored or ledgered: the page text stays in this call.
 * Throws a ZodError (→ 400) for a request that doesn't match `realityLensRequestSchema`.
 */
export async function runRealityLens(input: RealityLensRequest, opts: { timeoutMs?: number } = {}): Promise<RealityLensOutcome> {
  const { text } = realityLensRequestSchema.parse(input);
  const r = await chatJson({
    system: REALITY_LENS_SYSTEM, user: asData('page_text', text), schema: realityLensVerdictJsonSchema, schemaName: 'reality_lens',
    zod: realityLensVerdictSchema, maxTokens: 450, timeoutMs: opts.timeoutMs ?? REALITY_LENS_TIMEOUT_MS,
  });
  if (!r.ok) return FAILURES[r.error];
  return { status: 200, body: { findings: keepFoundFindings(text, r.value.findings), ms: r.ms } };
}
