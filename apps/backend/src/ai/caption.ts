import {
  captionRequestSchema, captionVerdictJsonSchema, captionVerdictSchema, findPii, maskPii,
  type CaptionRequest, type CaptionResponse, type PiiKind,
} from '@shieldarc/shared';
import { chatJson } from '../llm/client';
import { CAPTION_SYSTEM } from '../llm/prompts';
import { asData } from '../llm/untrusted';

export type CaptionOutcome =
  | { status: 200; body: CaptionResponse }
  | { status: 502 | 503 | 504; body: { error: 'Local AI Engine Offline' | 'timeout' | 'invalid' } };

const FAILURES = {
  offline: { status: 503, body: { error: 'Local AI Engine Offline' } },
  timeout: { status: 504, body: { error: 'timeout' } },
  invalid: { status: 502, body: { error: 'invalid' } },
} as const;

const MAX_SPANS = 8;
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** A claimed span as it really occurs in `text` (ignoring case and whitespace), or null if the model made it up. */
function locate(claim: string, text: string): { index: number; match: string } | null {
  const words = claim.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return null;
  const m = new RegExp(words.map(escapeRe).join('\\s+'), 'i').exec(text);
  return m ? { index: m.index, match: m[0] } : null;
}

/**
 * Task 6.6: is this caption doxxing the child, and a safer version of it. The model's answer is checked by code:
 * its spans must occur in the caption, the shared PII regexes are always added (so the model can't miss a phone
 * number), and the rewrite never keeps a span or a regex hit. Nothing is logged, stored or ledgered: the content
 * script raises the alert itself ("Location and ID removed before posting"), without the caption.
 * Throws a ZodError (→ 400) for a request that doesn't match `captionRequestSchema`.
 */
const digitWords = (s: string): string[] => s.match(/[\p{L}\p{N}]*\p{N}[\p{L}\p{N}]*/gu) ?? [];
const wholeWord = (w: string) => new RegExp(`(?<![\\p{L}\\p{N}])${escapeRe(w)}(?![\\p{L}\\p{N}])`, 'iu');

export async function runCaption(input: CaptionRequest, opts: { timeoutMs?: number } = {}): Promise<CaptionOutcome> {
  const { text } = captionRequestSchema.parse(input);
  const hits = findPii(text);
  const r = await chatJson({
    system: CAPTION_SYSTEM, user: asData('caption', text), schema: captionVerdictJsonSchema, schemaName: 'caption',
    zod: captionVerdictSchema, maxTokens: 300, timeoutMs: opts.timeoutMs,
  });
  if (!r.ok) return FAILURES[r.error];

  const found = new Map<string, { index: number; match: string }>();
  for (const s of [...r.value.spans.map((c) => locate(c, text)), ...hits]) {
    if (s && !found.has(s.match.toLowerCase())) found.set(s.match.toLowerCase(), { index: s.index, match: s.match });
  }
  const spans = [...found.values()].sort((a, b) => a.index - b.index).slice(0, MAX_SPANS).map((s) => s.match);
  const risky = hits.length > 0 || r.value.risky;
  const piiKinds = [...new Set(hits.map((h) => h.kind))] as PiiKind[];

  let safeRewrite = text;
  if (risky) {
    const clean = (t: string) => {
      let out = maskPii(t); // regex hits first, with their label ("[phone removed]")
      for (const s of spans) out = out.replace(new RegExp(s.split(/\s+/).map(escapeRe).join('\\s+'), 'gi'), '[removed]');
      return out;
    };
    safeRewrite = clean(r.value.safeRewrite.trim().slice(0, 1000) || maskPii(text, hits));
    // The model may paraphrase a span ("Class 7C at DPS" → "Class 7C at a school"), so removing whole spans misses
    // it. A word with a digit in it (7C, 4B, a roll or flat number) that still survives from a span means the
    // rewrite can't be trusted: start again from the caption itself, with every span removed.
    if (spans.flatMap(digitWords).some((w) => wholeWord(w).test(safeRewrite))) safeRewrite = clean(text);
  }
  return { status: 200, body: { risky, spans, safeRewrite, piiKinds, ms: r.ms } };
}
