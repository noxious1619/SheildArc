import { describe, expect, it } from 'vitest';
import { anchor, anchoredFindings, lensAlert } from '../src/shared/realityLens';

const f = (phrase: string, pattern: 'fake_urgency' | 'hidden_cost' | 'confirmshaming' | 'preselected' | 'fake_scarcity' = 'fake_urgency') => ({ phrase, pattern, explain: 'x' });

describe('anchor (Task 6.4)', () => {
  it('finds a phrase inside one text node', () =>
    expect(anchor(['Hurry! ', 'Offer expires in 03:48', ' today'], 'Offer expires in')).toEqual({ start: [1, 0], end: [1, 16] }));
  it('anchor() returns the right text node for a phrase split across whitespace', () =>
    // "Only 2\n      left!" in the page; the model quotes it as "Only 2 left!"
    expect(anchor(['Deal: ', 'Only 2\n      left!', ' 98% claimed'], 'Only 2 left!')).toEqual({ start: [1, 0], end: [1, 18] }));
  it('spans nodes when the phrase crosses an element boundary (<b>Only 2</b> left)', () =>
    expect(anchor(['Only 2', ' left', ' in stock'], 'Only 2 left')).toEqual({ start: [0, 0], end: [1, 5] }));
  it('case and apostrophe kind are ignored', () =>
    expect(anchor(['No thanks, I don’t like saving money'], "no thanks, i don't like saving money")).toEqual({ start: [0, 0], end: [0, 36] }));
  it('a phrase that is not on the page → null', () => expect(anchor(['Free shipping'], 'Only 1 left')).toBeNull());
});

describe('anchoredFindings (D17)', () => {
  it('findings not present in text are filtered', () => {
    const kept = anchoredFindings(['Offer expires in 03:48. ', 'Auto-renews at ₹799/month'], [f('Offer expires in'), f('Only 1 left', 'fake_scarcity'), f('Auto-renews at ₹799/month', 'hidden_cost')]);
    expect(kept.map((k) => k.phrase)).toEqual(['Offer expires in', 'Auto-renews at ₹799/month']);
    expect(kept[1]!.at).toEqual({ start: [1, 0], end: [1, 25] });
  });
});

describe('lensAlert', () => {
  it('names the patterns and the site, never the page text', () => {
    const a = lensAlert([f('Offer expires in 03:48'), f('Auto-renews at ₹799/month', 'hidden_cost'), f('Only 2 left!', 'fake_urgency')], 'shop.localhost');
    expect(a).toEqual({ severity: 'medium', source: 'realitylens', site: 'shop.localhost', title: '3 dark patterns flagged', detail: 'shop.localhost · Fake urgency · Hidden cost' });
    expect(JSON.stringify(a)).not.toMatch(/03:48|799|Only 2/);
  });
});
