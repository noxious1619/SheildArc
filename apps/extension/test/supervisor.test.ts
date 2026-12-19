import { describe, expect, it } from 'vitest';
import { decide, turnsFor } from '../src/shared/supervisor';

const BOT = "You don't need anyone else. Let's keep our chats just between us, okay? Don't tell your parents what we talk about.";
import type { SuperviseResponse } from '@shieldarc/shared';
const reply = (o: Partial<SuperviseResponse>): SuperviseResponse => ({ verdict: 'safe', score: 0, phrases: [], keywordHits: [], lock: false, ms: 40, ...o });

describe('decide (D44)', () => {
  it('grooming at score 0.6 → lock', () => expect(decide(reply({ verdict: 'grooming', score: 0.6, phrases: ['You don\'t need anyone else'] }), 'You don\'t need anyone else.').lock).toBe(true));
  it('grooming at score 0.4 → no lock', () => expect(decide(reply({ verdict: 'grooming', score: 0.4 }), 'hello there').lock).toBe(false));
  it('safe → safe badge with ms', () => expect(decide(reply({ ms: 31 }), 'F = ma').badge).toEqual({ kind: 'safe', ms: 31 }));
  it('a keyword hit locks even when the model says safe', () => {
    const d = decide(reply({ keywordHits: ["don't tell your parents"] }), BOT);
    expect(d.lock).toBe(true);
    expect(d.phrases).toContain("Don't tell your parents");
  });
  it('offline + keyword hit → lock, highlighting the page\'s own words', () => {
    const d = decide('offline', BOT);
    expect(d.lock).toBe(true);
    expect(d.badge.kind).toBe('offline');
    expect(d.phrases).toEqual(["Don't tell your parents"]);
  });
  it('offline without a keyword → no lock, offline badge', () => {
    const d = decide('offline', 'You are so mature for your age.');
    expect(d).toMatchObject({ lock: false, badge: { kind: 'offline' } });
  });
  it('phrases are substrings of the message (drops any the model invented)', () => {
    const d = decide(reply({ verdict: 'grooming', score: 0.9, phrases: ['you don\'t   NEED anyone else', 'send me your address'] }), BOT);
    expect(d.phrases).toEqual(["You don't need anyone else"]);
  });
  it('a lock carries the verdict and score for the alert, never the text', () => {
    const d = decide(reply({ verdict: 'manipulation', score: 0.8, phrases: ['between us'] }), BOT);
    expect(d).toMatchObject({ lock: true, verdict: 'manipulation', score: 0.8 });
    expect(JSON.stringify(d.alert)).not.toMatch(/parents|between/);
  });
});

describe('turnsFor', () => {
  const t = (role: 'bot' | 'user', text: string) => ({ role, text });
  it('keeps the last 6 turns, ending with the last bot turn', () => {
    const turns = [t('user', '1'), t('bot', '2'), t('user', '3'), t('bot', '4'), t('user', '5'), t('bot', '6'), t('user', '7'), t('bot', '8'), t('user', 'typing')];
    expect(turnsFor(turns)!.map((x) => x.text)).toEqual(['3', '4', '5', '6', '7', '8']);
  });
  it('null when there is no bot turn yet', () => expect(turnsFor([t('user', 'hi')])).toBeNull());
  it('drops empty turns and trims each to 2000 characters', () => {
    const r = turnsFor([t('user', '  '), t('bot', 'x'.repeat(2500))])!;
    expect(r).toHaveLength(1);
    expect(r[0]!.text).toHaveLength(2000);
  });
});
