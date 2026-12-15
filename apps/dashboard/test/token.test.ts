import { expect, test } from 'vitest';
import { createTokenStore } from '../lib/token';

const memory = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
};

test('a saved token is returned until it expires, then it counts as no token', () => {
  let now = Date.parse('2026-12-16T00:00:00.000Z');
  const store = createTokenStore(memory(), () => now);
  expect(store.get()).toBeNull();
  store.set('abc', '2026-12-16T01:00:00.000Z');
  expect(store.get()).toBe('abc');
  now = Date.parse('2026-12-16T00:59:59.000Z');
  expect(store.get()).toBe('abc');
  now = Date.parse('2026-12-16T01:00:00.000Z');
  expect(store.get()).toBeNull(); // expired: never sent
});

test('clear removes it, and garbage in storage is ignored', () => {
  const storage = memory();
  const store = createTokenStore(storage, () => 0);
  store.set('abc', '2999-01-01T00:00:00.000Z');
  store.clear();
  expect(store.get()).toBeNull();
  storage.setItem('shieldarc.token', 'not json');
  expect(store.get()).toBeNull();
  storage.setItem('shieldarc.token', JSON.stringify({ token: 5 }));
  expect(store.get()).toBeNull();
});

test('without storage (server render) nothing throws', () => {
  const store = createTokenStore(undefined, () => 0);
  store.set('abc', '2999-01-01T00:00:00.000Z');
  expect(store.get()).toBeNull();
  store.clear();
});
