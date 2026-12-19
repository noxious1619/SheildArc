import { z } from 'zod';

// Task 6.4 (Reality Lens, Screen 3). The content script sends the page's visible text; the local model names the
// dark patterns it sees, quoting the page. D17: a callout may only anchor on words that are really on the page, so
// `findPhrase` / `keepFoundFindings` live here, once: the backend filters the model's answer with them, and the
// content script can use `findPhrase` on each text node to anchor the callout.

export const darkPatternSchema = z.enum(['fake_urgency', 'hidden_cost', 'confirmshaming', 'preselected', 'fake_scarcity']);
export type DarkPattern = z.infer<typeof darkPatternSchema>;

/** The callout's heading for each pattern. */
export const DARK_PATTERN_LABELS: Record<DarkPattern, string> = {
  fake_urgency: 'Fake urgency',
  hidden_cost: 'Hidden cost',
  confirmshaming: 'Confirmshaming',
  preselected: 'Pre-ticked add-on',
  fake_scarcity: 'Fake scarcity',
};

export const REALITY_LENS_MAX_TEXT = 4000;
export const REALITY_LENS_MAX_FINDINGS = 8;
const MAX_EXPLAIN = 200;
const MIN_PHRASE = 3;

/** `POST /api/ai/reality-lens`: the page's visible text only (the content script trims it to 4000 characters). */
export const realityLensRequestSchema = z.object({
  text: z.string().max(REALITY_LENS_MAX_TEXT).refine((t) => t.trim().length > 0, 'text is blank'),
});

export const realityLensFindingSchema = z.object({ phrase: z.string(), pattern: darkPatternSchema, explain: z.string() });
/** What the local model returns. */
export const realityLensVerdictSchema = z.object({ findings: z.array(realityLensFindingSchema) });
/** `response_format.json_schema.schema` for Ollama (without the `$schema` key it rejects). */
export const realityLensVerdictJsonSchema: object = (() => {
  const { $schema: _dropped, ...rest } = z.toJSONSchema(realityLensVerdictSchema) as Record<string, unknown>;
  return rest;
})();
/** What the endpoint returns: only findings whose phrase is on the page, in page order, in the page's own words. */
export const realityLensResponseSchema = z.object({
  findings: z.array(realityLensFindingSchema.extend({ phrase: z.string().min(MIN_PHRASE), explain: z.string().max(MAX_EXPLAIN) }))
    .max(REALITY_LENS_MAX_FINDINGS),
  ms: z.number(),
});

export type RealityLensRequest = z.infer<typeof realityLensRequestSchema>;
export type RealityLensFinding = z.infer<typeof realityLensFindingSchema>;
export type RealityLensVerdict = z.infer<typeof realityLensVerdictSchema>;
export type RealityLensResponse = z.infer<typeof realityLensResponseSchema>;

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const APOSTROPHES = /['‘’ʼ`´]/g;

/**
 * Where `phrase` occurs in `text`: the exact string first, else ignoring case, runs of whitespace and the kind of
 * apostrophe. Returns the text as the page has it, or null (the model made it up, or it is under 3 characters).
 */
export function findPhrase(text: string, phrase: string): { index: number; match: string } | null {
  const p = phrase.trim();
  if (p.length < MIN_PHRASE) return null;
  const exact = text.indexOf(p);
  if (exact >= 0) return { index: exact, match: p };
  const words = p.split(/\s+/).map((w) => escapeRe(w).replace(APOSTROPHES, "['‘’ʼ`´]"));
  const m = new RegExp(words.join('\\s+'), 'i').exec(text);
  return m ? { index: m.index, match: m[0] } : null;
}

/** The model's findings that are really on the page: page order, the page's wording, one per phrase, at most 8. */
export function keepFoundFindings(text: string, findings: readonly RealityLensFinding[]): RealityLensResponse['findings'] {
  const seen = new Set<string>();
  const kept: Array<RealityLensFinding & { index: number }> = [];
  for (const f of findings) {
    const at = findPhrase(text, f.phrase);
    if (!at || seen.has(at.match.toLowerCase())) continue;
    seen.add(at.match.toLowerCase());
    kept.push({ phrase: at.match, pattern: f.pattern, explain: f.explain.trim().slice(0, MAX_EXPLAIN), index: at.index });
  }
  return kept.sort((a, b) => a.index - b.index).slice(0, REALITY_LENS_MAX_FINDINGS).map(({ index: _i, ...f }) => f);
}
