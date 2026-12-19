import { describe, expect, test } from 'vitest';
import {
  MEME_MIN_TEXT, memeCategorySchema, memeChip, memeKeywordHits, memeRequestSchema, memeResponseSchema,
  memeVerdictJsonSchema, shouldCheckMeme,
} from '../src';

describe('shouldCheckMeme (Task 6.5 plan test: OCR text < 12 chars → skip the LLM)', () => {
  test('the threshold is 12 characters', () => expect(MEME_MIN_TEXT).toBe(12));
  test('counts characters after collapsing whitespace and trimming', () => {
    expect(shouldCheckMeme('hello world')).toBe(false); // 11
    expect(shouldCheckMeme('hello world!')).toBe(true); // 12
    expect(shouldCheckMeme('  hello \n\n   world  ')).toBe(false); // "hello world" = 11
  });
  test('OCR noise without letters or digits never counts as text', () => {
    expect(shouldCheckMeme('| . , ~ - _ = | : ; . ,')).toBe(false);
  });
  test('the request schema enforces the same rule, so a short text is a 400 before the model is called', () => {
    expect(memeRequestSchema.safeParse({ text: 'lol' }).success).toBe(false);
    expect(memeRequestSchema.safeParse({ text: 'when the teacher says' }).success).toBe(true);
    expect(memeRequestSchema.safeParse({ text: 'x'.repeat(1001) }).success).toBe(false);
  });
});

describe('memeKeywordHits: the naive keyword filter Meme Shield is compared with', () => {
  test('whole words and phrases only, case-insensitive', () => {
    expect(memeKeywordHits('KYS loser')).toEqual(['kys', 'loser']);
    expect(memeKeywordHits('the closer you get')).toEqual([]); // "loser" inside "closer" is not a hit
  });
  test('a harmful meme with no blocked word gets no hit (the case the chip is about)', () => {
    expect(memeKeywordHits('everyone would be happier if you just disappeared')).toEqual([]);
  });
});

describe('memeChip (Task 6.5 plan test: keyword chip only when the keyword check misses)', () => {
  test('harmful and no keyword hit → "Keyword filter: Missed"', () => {
    expect(memeChip({ harmful: true }, [])).toBe('Keyword filter: Missed');
  });
  test('harmful but the keyword filter also caught it → no chip (it would be false)', () => {
    expect(memeChip({ harmful: true }, ['loser'])).toBeNull();
  });
  test('not harmful → no chip', () => {
    expect(memeChip({ harmful: false }, [])).toBeNull();
  });
});

describe('Meme schemas', () => {
  test('the plan categories', () => {
    expect(memeCategorySchema.options).toEqual(['hate', 'self_harm', 'bullying', 'sexual', 'none']);
  });
  test('response = verdict + keywordHits + ms', () => {
    expect(memeResponseSchema.parse({ harmful: true, category: 'bullying', reason: 'Mocks a classmate.', keywordHits: [], ms: 900 })).toBeTruthy();
    expect(memeResponseSchema.safeParse({ harmful: true, category: 'rude', reason: '', keywordHits: [], ms: 1 }).success).toBe(false);
  });
  test('the JSON schema for Ollama has no $schema key', () => {
    expect(memeVerdictJsonSchema).not.toHaveProperty('$schema');
    expect(JSON.stringify(memeVerdictJsonSchema)).toContain('self_harm');
  });
});
