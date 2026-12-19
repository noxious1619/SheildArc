import { describe, expect, it } from 'vitest';
import { memeAlert, memeCandidate, memeOverlay, memeStep } from '../src/shared/meme';

const harmful = { harmful: true, category: 'bullying' as const, reason: 'Mocks a classmate.', ms: 900 };

describe('Meme Shield (Task 6.5)', () => {
  it('OCR text < 12 chars → skip LLM', () => {
    expect(memeStep('LOL ok')).toBe('skip');
    expect(memeStep('  ...  !!!  ---  ')).toBe('skip'); // punctuation noise isn't text
    expect(memeStep('Nobody would even notice if you were gone')).toBe('check');
  });
  it('keyword-chip shown only when keyword check misses', () => {
    expect(memeOverlay({ ...harmful, keywordHits: [] }).chip).toBe('Keyword filter: Missed');
    expect(memeOverlay({ ...harmful, keywordHits: ['loser'] }).chip).toBeNull();
    expect(memeOverlay({ ...harmful, harmful: false, category: 'none', keywordHits: [] }).chip).toBeNull();
  });
  it('overlay label is the measured, honestly-named one', () =>
    expect(memeOverlay({ ...harmful, keywordHits: [] }).label).toBe('Meme Shield · OCR + Local LLM: Caught'));
  it('candidates: at least 200×200', () => {
    expect(memeCandidate(200, 200)).toBe(true);
    expect(memeCandidate(640, 199)).toBe(false);
  });
  it('the alert is high/meme with the category, never the meme text or reason', () => {
    const a = memeAlert({ ...harmful, keywordHits: [] }, 'social-feed.localhost');
    expect(a).toEqual({ severity: 'high', source: 'meme', site: 'social-feed.localhost', title: 'Harmful meme hidden', detail: 'social-feed.localhost · Bullying · keyword filter missed it' });
    expect(JSON.stringify(a)).not.toContain('classmate');
  });
});
