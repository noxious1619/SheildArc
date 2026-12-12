import { expect, test } from 'vitest';
import { matchesDomain, normalizeDomain } from '../src/domains';

test('normalizeDomain strips scheme, www, path and port', () => {
  expect(normalizeDomain('https://WWW.Instagram.com/reels/x')).toBe('instagram.com');
  expect(normalizeDomain('tiktok.com:443')).toBe('tiktok.com');
  expect(normalizeDomain('  Discord.com/ ')).toBe('discord.com');
});

test('matchesDomain is exact or subdomain only', () => {
  expect(matchesDomain('m.instagram.com', 'instagram.com')).toBe(true);
  expect(matchesDomain('instagram.com', 'instagram.com')).toBe(true);
  expect(matchesDomain('notinstagram.com', 'instagram.com')).toBe(false);
});

test('normalizeDomain handles userinfo and protocol-relative input', () => {
  expect(normalizeDomain('https://user:pw@www.example.com:8080/x')).toBe('example.com');
  expect(normalizeDomain('//cdn.example.com/a.js')).toBe('cdn.example.com');
  expect(normalizeDomain('user@site.com')).toBe('site.com');
  expect(normalizeDomain('example.com.')).toBe('example.com');
});
