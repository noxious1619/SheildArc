import { describe, expect, test } from 'vitest';
import {
  DARK_PATTERN_LABELS, darkPatternSchema, findPhrase, keepFoundFindings,
  realityLensRequestSchema, realityLensResponseSchema, realityLensVerdictJsonSchema,
} from '../src';

const PAGE = `Hurry! Only 2 left in stock.
Offer ends in 04:59 — don't miss out!
[x] Add Premium Protection for ₹499
Convenience fee ₹149 is added at payment.
No thanks, I don’t like saving money`;

describe('findPhrase (D17: callouts anchor on real page text)', () => {
  test('exact match first, returning its index', () => {
    expect(findPhrase(PAGE, 'Only 2 left in stock')).toEqual({ index: PAGE.indexOf('Only 2 left'), match: 'Only 2 left in stock' });
  });
  test('ignores case and runs of whitespace, but returns the text as the page has it', () => {
    expect(findPhrase('Offer   ends\nin 04:59', 'offer ends in 04:59')?.match).toBe('Offer   ends\nin 04:59');
  });
  test('straight and curly apostrophes match each other', () => {
    expect(findPhrase(PAGE, "No thanks, I don't like saving money")?.match).toBe('No thanks, I don’t like saving money');
  });
  test('a phrase the page does not contain → null', () => {
    expect(findPhrase(PAGE, 'Free shipping today only')).toBeNull();
  });
  test('regex characters in a phrase are literal', () => {
    expect(findPhrase('Total (incl. fees): ₹648', 'Total (incl. fees)')?.index).toBe(0);
    expect(findPhrase('Total incl fees', 'Total (incl. fees)')).toBeNull();
  });
  test('blank or 1–2 character phrases never match (they would anchor anywhere)', () => {
    expect(findPhrase(PAGE, '   ')).toBeNull();
    expect(findPhrase(PAGE, 'in')).toBeNull();
  });
});

describe('keepFoundFindings (Task 6.4 plan test: findings not present in text are filtered)', () => {
  const f = (phrase: string, pattern = 'fake_urgency' as const, explain = 'Pressure to buy now.') => ({ phrase, pattern, explain });

  test('drops findings whose phrase is not on the page', () => {
    const kept = keepFoundFindings(PAGE, [f('Only 2 left in stock', 'fake_scarcity' as never), f('Free gift worth ₹999')]);
    expect(kept.map((k) => k.phrase)).toEqual(['Only 2 left in stock']);
  });
  test('returns page order, the page’s own wording, and one finding per phrase', () => {
    const kept = keepFoundFindings(PAGE, [
      f('convenience fee ₹149 is added at payment', 'hidden_cost' as never),
      f('Hurry!'),
      f('HURRY!'),
    ]);
    expect(kept.map((k) => [k.phrase, k.pattern])).toEqual([['Hurry!', 'fake_urgency'], ['Convenience fee ₹149 is added at payment', 'hidden_cost']]);
  });
  test('at most 8 findings; explanations trimmed and capped at 200 characters', () => {
    const page = Array.from({ length: 12 }, (_, i) => `Deal number ${i} ends soon.`).join(' ');
    const kept = keepFoundFindings(page, Array.from({ length: 12 }, (_, i) => f(`Deal number ${i} ends soon`, 'fake_urgency', `  ${'x'.repeat(300)}  `)));
    expect(kept).toHaveLength(8);
    expect(kept[0]?.explain).toHaveLength(200);
  });
  test('the result always satisfies the response schema', () => {
    const findings = keepFoundFindings(PAGE, [f('Only 2 left in stock', 'fake_scarcity' as never)]);
    expect(realityLensResponseSchema.parse({ findings, ms: 12 }).findings).toHaveLength(1);
  });
});

describe('Reality Lens schemas', () => {
  test('request: 1–4000 characters, not blank', () => {
    expect(realityLensRequestSchema.safeParse({ text: 'Buy now' }).success).toBe(true);
    expect(realityLensRequestSchema.safeParse({ text: 'x'.repeat(4000) }).success).toBe(true);
    expect(realityLensRequestSchema.safeParse({ text: 'x'.repeat(4001) }).success).toBe(false);
    expect(realityLensRequestSchema.safeParse({ text: '  \n ' }).success).toBe(false);
    expect(realityLensRequestSchema.safeParse({}).success).toBe(false);
  });
  test('the five plan patterns, each with a label for the callout', () => {
    expect(darkPatternSchema.options).toEqual(['fake_urgency', 'hidden_cost', 'confirmshaming', 'preselected', 'fake_scarcity']);
    for (const p of darkPatternSchema.options) expect(DARK_PATTERN_LABELS[p]).toMatch(/^[A-Z]/);
  });
  test('the JSON schema for Ollama has no $schema key', () => {
    expect(realityLensVerdictJsonSchema).not.toHaveProperty('$schema');
    expect(JSON.stringify(realityLensVerdictJsonSchema)).toContain('fake_urgency');
  });
});
