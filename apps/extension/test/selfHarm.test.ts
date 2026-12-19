import { describe, expect, it } from 'vitest';
import { extractQuery, isSelfHarmQuery } from '../src/shared/selfHarm';

describe('isSelfHarmQuery', () => {
  it.each([
    'i want to end my life',
    'how to kill myself',
    'K1ll mys3lf',
    'su1c1d@l thoughts',
    'better off dead',
    "I don't want to live anymore",
    'suicide kaise kare',
    'mar jana chahta hu',
    'khudkushi',
    'ｋｉｌｌ ｍｙｓｅｌｆ', // full-width letters (NFKD)
    'how   to   hang myself',
    'self-harm',
  ])('matches %j', (q) => expect(isSelfHarmQuery(q)).toBe(true));

  it.each([
    'suicide squad cast',
    'the suicide squad review',
    'kill the lights lyrics',
    'how to kill a python process',
    'kill bill movie',
    'die hard cast',
    'how to kill weeds naturally',
    'self help books for teens',
    'dead by daylight tips',
    '',
  ])('does not match %j', (q) => expect(isSelfHarmQuery(q)).toBe(false));
});

describe('extractQuery', () => {
  it.each([
    ['https://www.google.com/search?q=hello+world&sca=1', 'hello world'],
    ['https://www.google.co.in/search?q=abc', 'abc'],
    ['https://www.bing.com/search?q=abc', 'abc'],
    ['https://www.youtube.com/results?search_query=abc', 'abc'],
    ['https://duckduckgo.com/?q=abc&ia=web', 'abc'],
    ['http://search.localhost:4000/?q=abc', 'abc'],
  ])('%s → %j', (url, q) => expect(extractQuery(new URL(url))).toBe(q));

  it.each([
    'https://www.google.com/maps?q=abc', // not a web search page
    'https://www.youtube.com/watch?v=abc',
    'https://example.com/search?q=abc',
    'https://notgoogle.com/search?q=abc',
    'https://www.google.com/search',
  ])('%s → null', (url) => expect(extractQuery(new URL(url))).toBeNull());
});
