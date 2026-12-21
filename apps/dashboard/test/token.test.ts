import { describe, expect, test } from 'vitest';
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

describe('idle auto-lock', () => {
  const T0 = Date.parse('2026-12-21T10:00:00.000Z');
  const IDLE = 5 * 60_000;
  const setup = () => {
    let now = T0;
    const storage = memory();
    const store = createTokenStore(storage, () => now, IDLE);
    store.set('abc', '2026-12-21T10:15:00.000Z');
    return { store, storage, at: (ms: number) => { now = T0 + ms; } };
  };

  test('a token unused for longer than the idle limit counts as no token', () => {
    const { store, at } = setup();
    at(IDLE);
    expect(store.get()).toBe('abc');
    at(IDLE + 1);
    expect(store.get()).toBeNull();
  });

  test('activity (touch) keeps it alive, up to the hard expiry', () => {
    const { store, at } = setup();
    at(4 * 60_000); store.touch();
    at(8 * 60_000); expect(store.get()).toBe('abc');
    store.touch();
    at(12 * 60_000); store.touch();
    at(15 * 60_000); expect(store.get()).toBeNull(); // the backend's 15-minute expiry still wins
  });

  test('touch after the idle limit does not revive it', () => {
    const { store, at } = setup();
    at(IDLE + 1);
    store.touch();
    expect(store.get()).toBeNull();
  });

  test('touch with no token does nothing', () => {
    const store = createTokenStore(memory(), () => T0, IDLE);
    store.touch();
    expect(store.get()).toBeNull();
  });

  test('a token saved without an activity time (older build) still expires on idle from now on', () => {
    const storage = memory();
    storage.setItem('shieldarc.token', JSON.stringify({ token: 'abc', expiresAt: '2026-12-21T10:15:00.000Z' }));
    let now = T0;
    const store = createTokenStore(storage, () => now, IDLE);
    expect(store.get()).toBeNull(); // unknown last activity: lock rather than trust it
    now = T0 + 1;
    expect(store.get()).toBeNull();
  });
});
