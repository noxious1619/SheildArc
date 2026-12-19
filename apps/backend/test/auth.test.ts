import type { DatabaseSync } from 'node:sqlite';
import { beforeEach, expect, test } from 'vitest';
import { listAlerts } from '../src/alertsStore';
import { checkPin, clearTokens, requireToken, setPin } from '../src/auth';
import { openDb } from '../src/db';
import { verifyLedger } from '../src/ledger';
import { seed } from '../src/seed';

const T0 = Date.parse('2026-12-16T10:00:00.000Z');
const MIN = 60_000;

let db: DatabaseSync;
beforeEach(() => {
  clearTokens();
  db = openDb(':memory:');
  seed(db, { pin: '1234' });
});

const ok = (pin = '1234', now = T0) => {
  const r = checkPin(db, pin, now);
  if (!r.ok) throw new Error(`expected a token, got ${JSON.stringify(r)}`);
  return r;
};
const wrongTimes = (n: number, now = T0) => Array.from({ length: n }, () => checkPin(db, '0000', now));

test('correct PIN gives a 64-hex token that requireToken accepts', () => {
  const r = ok();
  expect(r.token).toMatch(/^[0-9a-f]{64}$/);
  expect(r.expiresAt).toBe(new Date(T0 + 15 * MIN).toISOString());
  expect(requireToken(r.token, T0)).toBe(true);
});

test('wrong PINs count down, and the third locks for 60 s', () => {
  expect(wrongTimes(3)).toEqual([
    { ok: false, attemptsLeft: 2 },
    { ok: false, attemptsLeft: 1 },
    { ok: false, lockedUntil: new Date(T0 + MIN).toISOString() },
  ]);
});

test('after 3 wrong, the 4th is locked out even with the correct PIN', () => {
  wrongTimes(3);
  expect(checkPin(db, '1234', T0 + 30_000)).toEqual({ ok: false, lockedUntil: new Date(T0 + MIN).toISOString() });
});

test('the lock expires after 60 s and the counter starts again', () => {
  wrongTimes(3);
  expect(checkPin(db, '0000', T0 + MIN + 1)).toEqual({ ok: false, attemptsLeft: 2 });
  expect(checkPin(db, '1234', T0 + MIN + 1).ok).toBe(true);
});

test('a correct PIN resets the failure count', () => {
  wrongTimes(2);
  ok();
  expect(checkPin(db, '0000', T0)).toEqual({ ok: false, attemptsLeft: 2 });
});

test('each failed attempt writes a pin/high alert without the digits, and the ledger still verifies', () => {
  checkPin(db, '9876', T0);
  checkPin(db, '5555', T0);
  const alerts = listAlerts(db, { source: 'pin' });
  expect(alerts).toHaveLength(2);
  for (const a of alerts) {
    expect(a).toMatchObject({ severity: 'high', source: 'pin', title: 'Failed PIN attempt' });
    expect(`${a.title} ${a.detail}`).not.toMatch(/9876|5555/);
  }
  expect(verifyLedger(db)).toEqual({ ok: true, count: 3 });
});

test('attempts made while locked are not checked and add no alert', () => {
  wrongTimes(3);
  checkPin(db, '1234', T0 + 1000);
  expect(listAlerts(db, { source: 'pin' })).toHaveLength(3);
});

test('a token expires after 15 min; unknown or missing tokens are refused', () => {
  const { token } = ok();
  expect(requireToken(token, T0 + 15 * MIN - 1)).toBe(true);
  expect(requireToken(token, T0 + 15 * MIN)).toBe(false);
  expect(requireToken(token, T0)).toBe(false); // the expired token was dropped
  expect(requireToken('nope', T0)).toBe(false);
  expect(requireToken(undefined, T0)).toBe(false);
});

test('clearTokens signs everyone out', () => {
  const { token } = ok();
  clearTokens();
  expect(requireToken(token, T0)).toBe(false);
});

test('setPin replaces the PIN and lifts a lock', () => {
  wrongTimes(3);
  setPin(db, '4321');
  expect(checkPin(db, '4321', T0).ok).toBe(true);
  expect(checkPin(db, '1234', T0)).toEqual({ ok: false, attemptsLeft: 2 });
});

test('setPin rejects anything but 4 digits', () => {
  for (const bad of ['12a4', '123', '12345', '']) expect(() => setPin(db, bad)).toThrow();
  expect(checkPin(db, '1234', T0).ok).toBe(true);
});
