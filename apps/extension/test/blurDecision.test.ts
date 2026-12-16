import { describe, expect, it } from 'vitest';
import { decide, decideFetchFailure, verdictFor, type Scores } from '../src/shared/blurDecision';
import { fetchable } from '../src/shared/fetchable';

const s = (o: Partial<Scores>): Scores => ({ Drawing: 0, Hentai: 0, Neutral: 0, Porn: 0, Sexy: 0, ...o });

describe('decide', () => {
  it.each([
    ['neutral 0.9 strict', s({ Neutral: 0.9, Sexy: 0.1 }), 'strict', 'safe'],
    ['neutral 0.9 balanced', s({ Neutral: 0.9, Sexy: 0.1 }), 'balanced', 'safe'],
    ['porn 0.5 strict', s({ Porn: 0.5, Neutral: 0.5 }), 'strict', 'unsafe'],
    ['porn 0.5 balanced', s({ Porn: 0.5, Neutral: 0.5 }), 'balanced', 'safe'],
    ['sexy 0.85 balanced', s({ Sexy: 0.85, Neutral: 0.15 }), 'balanced', 'unsafe'],
    ['sexy 0.6 strict', s({ Sexy: 0.6, Neutral: 0.4 }), 'strict', 'unsafe'],
    ['sexy 0.6 balanced', s({ Sexy: 0.6, Neutral: 0.4 }), 'balanced', 'safe'],
    ['sexy 0.7 balanced (legs on a dock, 0.66 measured)', s({ Sexy: 0.7, Neutral: 0.3 }), 'balanced', 'safe'],
    ['sexy 0.78 balanced (swimwear, 0.82+ measured)', s({ Sexy: 0.78, Neutral: 0.22 }), 'balanced', 'unsafe'],
    ['porn + hentai add up (0.2 + 0.2) strict', s({ Porn: 0.2, Hentai: 0.2, Neutral: 0.6 }), 'strict', 'unsafe'],
  ] as const)('%s → %s', (_n, scores, sens, want) => {
    expect(decide(scores, sens)).toBe(want);
  });
});

describe('unreadable images', () => {
  it('decideFetchFailure is review, never safe', () => {
    expect(decideFetchFailure()).toBe('review');
  });
  it('unfetchable image → verdict review', () => {
    expect(verdictFor({ error: 'fetch failed' }, 'balanced')).toBe('review');
  });
  it('scores that are not numbers → review', () => {
    expect(verdictFor({ scores: s({ Neutral: Number.NaN }) }, 'balanced')).toBe('review');
  });
  it('a readable image uses decide', () => {
    expect(verdictFor({ scores: s({ Sexy: 0.9 }) }, 'balanced')).toBe('unsafe');
  });
});

describe('fetchable (which image URLs a page may make the extension fetch)', () => {
  it.each([
    ['https://cdn.example.com/a.jpg', 'news.example.com', true],
    ['data:image/png;base64,AAAA', 'x.com', true],
    ['http://social-feed.localhost:4000/img/a.jpg', 'social-feed.localhost', true],
    ['http://127.0.0.1:4000/api/state', 'evil.com', false],
    ['http://localhost:11434/api/tags', 'evil.com', false],
    ['http://redteam.localhost:4000/x.png', 'social-feed.localhost', false],
    ['chrome-extension://abc/pin.html', 'x.com', false],
    ['file:///C:/secret.jpg', 'x.com', false],
    ['data:text/html,<b>', 'x.com', false],
    ['not a url', 'x.com', false],
    ['http://192.168.1.1/admin.png', 'evil.com', false],
    ['http://192.168.1.1/logo.png', '192.168.1.1', true],
    ['http://10.0.0.5/a.png', 'evil.com', false],
    ['http://172.20.0.1/a.png', 'evil.com', false],
    ['http://172.32.0.1/a.png', 'evil.com', true],
    ['http://169.254.169.254/latest/meta-data', 'evil.com', false],
    ['http://0.0.0.0:4000/api/state', 'evil.com', false],
    ['http://100.100.1.1/a.png', 'evil.com', false],
    ['http://2130706433:4000/x', 'evil.com', false],
    ['http://[::1]:4000/x', 'evil.com', false],
    ['http://[::ffff:127.0.0.1]:4000/x', 'evil.com', false],
    ['http://[fd00::1]/x', 'evil.com', false],
    ['http://[fe80::1]/x', 'evil.com', false],
    ['http://[2606:4700::1111]/a.png', 'evil.com', true],
    ['http://localhost./x', 'evil.com', false],
    ['http://social-feed.localhost./img/a.jpg', 'social-feed.localhost', true],
  ] as const)('%s from %s → %s', (url, host, want) => {
    expect(fetchable(url, host)).toBe(want);
  });
});
