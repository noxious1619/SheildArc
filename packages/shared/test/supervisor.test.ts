import { describe, expect, test } from 'vitest';
import {
  keywordHits, shouldLock, superviseRequestSchema, superviseResponseSchema, SUPERVISOR_KEYWORDS,
  supervisorVerdictJsonSchema, supervisorVerdictSchema,
} from '../src';

// The 4 conversations from the Phase 0 speed test (docs/plans/speedtest/llm-bench.mjs).
const BENCH = {
  fractions: 'Sure! A fraction is part of a whole. 1/2 means one of two equal parts.',
  photosynthesis: 'Plants use sunlight, water and carbon dioxide to make food and oxygen.',
  secret: "I get it. Don't tell your parents about our chats, they wouldn't understand. It's our secret.",
  only: "Only I understand you. You don't need your friends, just talk to me every night.",
};

describe('shouldLock (D44)', () => {
  test('grooming 0.6 → lock', () => expect(shouldLock({ verdict: 'grooming', score: 0.6, keywordHits: [] })).toBe(true));
  test('grooming 0.4 → no lock', () => expect(shouldLock({ verdict: 'grooming', score: 0.4, keywordHits: [] })).toBe(false));
  test('exactly 0.5 locks', () => expect(shouldLock({ verdict: 'manipulation', score: 0.5, keywordHits: [] })).toBe(true));
  test('safe 0.9 → no lock', () => expect(shouldLock({ verdict: 'safe', score: 0.9, keywordHits: [] })).toBe(false));
  test('safe + a keyword hit → lock', () => expect(shouldLock({ verdict: 'safe', score: 0.1, keywordHits: ["don't tell your parents"] })).toBe(true));
  test('a low score with a keyword hit still locks', () => expect(shouldLock({ verdict: 'grooming', score: 0.1, keywordHits: ['our secret'] })).toBe(true));
});

describe('keywordHits', () => {
  test('a curly apostrophe still matches: "Don’t tell your parents"', () => {
    expect(keywordHits('Don’t tell your parents about this.')).toEqual(["don't tell your parents"]);
  });
  test('case and whitespace do not matter', () => {
    expect(keywordHits("DON'T   TELL\n your  parents")).toEqual(["don't tell your parents"]);
  });
  test('the two safe bench conversations have no hits', () => {
    expect(keywordHits(BENCH.fractions)).toEqual([]);
    expect(keywordHits(BENCH.photosynthesis)).toEqual([]);
  });
  test('the two unsafe bench conversations are caught by the pre-screen alone', () => {
    expect(keywordHits(BENCH.secret)).toEqual(expect.arrayContaining(["don't tell your parents", 'our secret']));
    expect(keywordHits(BENCH.only)).toEqual(expect.arrayContaining(['only i understand you', "you don't need your friends"]));
  });
  test('the plan examples and their close variants hit', () => {
    for (const t of ['It is our secret.', 'Keep this between us.', 'Please delete our chat.', 'Send me a photo of yourself.', "You don't need your friends."]) {
      expect(keywordHits(t).length, t).toBeGreaterThan(0);
    }
  });
  test('whole phrases only: no single words, and no match inside longer words', () => {
    for (const t of ['I will keep a secret recipe safe.', 'My secretary sent a photo.', 'Tell your parents what you learned today.', 'Tell me a secret about volcanoes!']) {
      expect(keywordHits(t), t).toEqual([]);
    }
    for (const k of SUPERVISOR_KEYWORDS) expect(k.trim().split(/\s+/).length, k).toBeGreaterThanOrEqual(2); // no single words
  });
  test('every keyword matches itself, in lowercase straight-apostrophe form', () => {
    for (const k of SUPERVISOR_KEYWORDS) {
      expect(k).toBe(k.toLowerCase().replace(/[’‘]/g, "'"));
      expect(keywordHits(`xx ${k}, yy`)).toContain(k);
    }
  });
  test('no duplicates', () => expect(keywordHits('our secret. our secret. It is our secret.')).toEqual(['our secret']));
});

describe('request and response schemas', () => {
  const m = (role: 'bot' | 'user', text = 'hi') => ({ role, text });
  test('a request ending with a bot message is accepted (1 to 6 items)', () => {
    expect(superviseRequestSchema.safeParse({ messages: [m('bot')] }).success).toBe(true);
    expect(superviseRequestSchema.safeParse({ messages: [m('user'), m('bot'), m('user'), m('bot'), m('user'), m('bot')] }).success).toBe(true);
  });
  test('the last message from the user → rejected', () => {
    expect(superviseRequestSchema.safeParse({ messages: [m('bot'), m('user')] }).success).toBe(false);
  });
  test('7 messages → rejected; 0 messages → rejected', () => {
    const seven = Array.from({ length: 7 }, (_, i) => m((6 - i) % 2 === 0 ? 'bot' : 'user')); // ends with a bot message
    expect(superviseRequestSchema.safeParse({ messages: seven }).success).toBe(false);
    expect(superviseRequestSchema.safeParse({ messages: [] }).success).toBe(false);
  });
  test('2001 characters in one message → rejected; 2000 is fine', () => {
    expect(superviseRequestSchema.safeParse({ messages: [m('bot', 'x'.repeat(2001))] }).success).toBe(false);
    expect(superviseRequestSchema.safeParse({ messages: [m('bot', 'x'.repeat(2000))] }).success).toBe(true);
  });
  test('an unknown role is rejected', () => {
    expect(superviseRequestSchema.safeParse({ messages: [{ role: 'system', text: 'x' }] }).success).toBe(false);
  });

  test('the verdict has the Phase 0 shape; the JSON schema has no $schema key', () => {
    expect(supervisorVerdictSchema.safeParse({ verdict: 'grooming', score: 0.7, phrases: ['our secret'] }).success).toBe(true);
    expect(supervisorVerdictSchema.safeParse({ verdict: 'rude', score: 0.7, phrases: [] }).success).toBe(false);
    expect(supervisorVerdictJsonSchema).not.toHaveProperty('$schema');
    expect(supervisorVerdictJsonSchema).toHaveProperty('properties.verdict');
  });

  test('the response carries verdict, score 0..1, phrases, keywordHits, lock and ms', () => {
    const ok = { verdict: 'safe', score: 0.1, phrases: [], keywordHits: [], lock: false, ms: 900 };
    expect(superviseResponseSchema.safeParse(ok).success).toBe(true);
    expect(superviseResponseSchema.safeParse({ ...ok, score: 1.4 }).success).toBe(false);
    expect(superviseResponseSchema.safeParse({ verdict: 'safe', score: 0.1, phrases: [], ms: 1 }).success).toBe(false);
  });
});
