import { expect, test } from 'vitest';
import { isPolicyLocked, parseRegQuery, parseTasklist, shouldFireTamper, toChromePolicies } from '../src/tamper';

const base = { chromeRunning: true, lastHeartbeatAt: 0, now: 40_000, thresholdMs: 35_000, gracefulPauseUntil: null, devMode: false, alreadyFired: false };
test('fires when chrome runs, heartbeat stale, no pause', () => expect(shouldFireTamper(base)).toBe(true));
test('silent when chrome is closed', () => expect(shouldFireTamper({ ...base, chromeRunning: false })).toBe(false));
test('silent within threshold (sleep/restart blip)', () => expect(shouldFireTamper({ ...base, now: 30_000 })).toBe(false));
test('silent during graceful pause', () => expect(shouldFireTamper({ ...base, gracefulPauseUntil: 60_000 })).toBe(false));
test('silent in dev mode', () => expect(shouldFireTamper({ ...base, devMode: true })).toBe(false));
test('fires once, not every tick', () => expect(shouldFireTamper({ ...base, alreadyFired: true })).toBe(false));
test('never-seen extension does not fire before first hello', () => expect(shouldFireTamper({ ...base, lastHeartbeatAt: null })).toBe(false));
test('fires again once the pause is over', () => expect(shouldFireTamper({ ...base, gracefulPauseUntil: 39_000 })).toBe(true));

// Captured shapes of `tasklist /FI ... /NH` and `reg query` output (CRLF).
const TASKS = '\r\nchrome.exe                   12345 Console                    1    210,532 K\r\nchrome.exe                   12888 Console                    1     45,120 K\r\n';
const NO_TASKS = 'INFO: No tasks are running which match the specified criteria.\r\n';
const CHROME = '\r\nHKEY_LOCAL_MACHINE\\SOFTWARE\\Policies\\Google\\Chrome\r\n    IncognitoModeAvailability    REG_DWORD    0x1\r\n    BrowserGuestModeEnabled    REG_DWORD    0x0\r\n    ForceGoogleSafeSearch    REG_DWORD    0x1\r\n\r\nHKEY_LOCAL_MACHINE\\SOFTWARE\\Policies\\Google\\Chrome\\URLBlocklist\r\n';
const BLOCKLIST = '\r\nHKEY_LOCAL_MACHINE\\SOFTWARE\\Policies\\Google\\Chrome\\URLBlocklist\r\n    1    REG_SZ    chrome://extensions\r\n    2    REG_SZ    chrome://settings/reset\r\n\r\n';
const EDGE = '\r\nHKEY_LOCAL_MACHINE\\SOFTWARE\\Policies\\Microsoft\\Edge\\URLBlocklist\r\n    1    REG_SZ    *\r\n\r\n';

test('parseTasklist: Chrome present or absent', () => {
  expect(parseTasklist(TASKS)).toBe(true);
  expect(parseTasklist(NO_TASKS)).toBe(false);
  expect(parseTasklist('')).toBe(false);
});

test('parseRegQuery reads hex DWORDs and strings', () => {
  expect(parseRegQuery(CHROME)).toEqual({ IncognitoModeAvailability: 1, BrowserGuestModeEnabled: 0, ForceGoogleSafeSearch: 1 });
  expect(parseRegQuery(BLOCKLIST)).toEqual({ '1': 'chrome://extensions', '2': 'chrome://settings/reset' });
  expect(parseRegQuery('')).toEqual({});
});

test('locked registry is locked', () => {
  const p = toChromePolicies(CHROME, BLOCKLIST, EDGE);
  expect(p).toEqual({ incognito: 1, guest: 0, safeSearch: 1, blocklistHasExtensions: true, edgeBlocked: true });
  expect(isPolicyLocked(p)).toBe(true);
});

test('missing keys read as null/false and unlocked', () => {
  const p = toChromePolicies('', '', '');
  expect(p).toEqual({ incognito: null, guest: null, safeSearch: null, blocklistHasExtensions: false, edgeBlocked: false });
  expect(isPolicyLocked(p)).toBe(false);
});

test('any one missing or wrong value means unlocked', () => {
  const full = toChromePolicies(CHROME, BLOCKLIST, EDGE);
  for (const broken of [{ incognito: 0 }, { guest: 1 }, { guest: null }, { safeSearch: null }, { blocklistHasExtensions: false }, { edgeBlocked: false }]) {
    expect(isPolicyLocked({ ...full, ...broken })).toBe(false);
  }
  expect(isPolicyLocked(toChromePolicies(CHROME, BLOCKLIST, ''))).toBe(false);
});
