import type { Alert } from '@shieldarc/shared';
import type { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, expect, test, vi, type Mock } from 'vitest';
import { listAlerts } from '../src/alertsStore';
import { openDb } from '../src/db';
import { verifyLedger } from '../src/ledger';
import { seed } from '../src/seed';
import { getPolicyLocked, recordHeartbeat, resetTamperForTests, startTamperMonitor, type ChromePolicies } from '../src/tamper';

const LOCKED: ChromePolicies = { incognito: 1, guest: 0, safeSearch: 1, blocklistHasExtensions: true, edgeBlocked: true };
const MISSING: ChromePolicies = { incognito: null, guest: null, safeSearch: null, blocklistHasExtensions: false, edgeBlocked: false };

let db: DatabaseSync;
let chrome: boolean;
let policies: ChromePolicies | Error;
let system: { devMode: boolean; judgeDemoMode: boolean; gracefulPauseUntil: number | null };
let onAlert: Mock<(a: Alert) => void>;
let onState: Mock<() => void>;
let stop: () => void;

beforeEach(() => {
  vi.useFakeTimers({ now: Date.parse('2026-12-16T10:00:00.000Z') });
  resetTamperForTests();
  db = openDb(':memory:');
  seed(db, { pin: '1234' });
  chrome = true;
  policies = LOCKED;
  system = { devMode: false, judgeDemoMode: false, gracefulPauseUntil: null };
  onAlert = vi.fn<(a: Alert) => void>();
  onState = vi.fn<() => void>();
  stop = startTamperMonitor({
    db,
    now: () => Date.now(),
    isChromeRunning: async () => chrome,
    readChromePolicies: async () => { if (policies instanceof Error) throw policies; return policies; },
    getSystem: () => system,
    onAlert,
    onState,
  });
});
afterEach(() => { stop(); vi.useRealTimers(); });

const run = (sec: number) => vi.advanceTimersByTimeAsync(sec * 1000);
const titles = () => listAlerts(db, { source: 'tamper' }).map((a) => a.title).reverse();
/** Heartbeats every 10 s, as the extension does. */
async function alive(sec: number) {
  for (let i = 0; i < sec; i += 10) { recordHeartbeat(Date.now()); await run(10); }
}

test('a steady heartbeat raises nothing', async () => {
  await alive(120);
  expect(titles()).toEqual([]);
});

test('a stale heartbeat fires once, not every tick', async () => {
  await alive(20);
  await run(120);
  expect(titles()).toEqual(['Extension Tampered']);
  expect(listAlerts(db, { source: 'tamper' })[0]!.severity).toBe('critical');
  expect(onAlert).toHaveBeenCalledTimes(1);
  expect(verifyLedger(db).ok).toBe(true);
});

test('Judge Demo Mode shrinks the threshold to 20 s', async () => {
  system.judgeDemoMode = true;
  recordHeartbeat(Date.now());
  await run(20);
  expect(titles()).toEqual([]);
  await run(5);
  expect(titles()).toEqual(['Extension Tampered']);
});

test('a heartbeat after an alarm reports back online and re-arms', async () => {
  recordHeartbeat(Date.now());
  await run(60);
  recordHeartbeat(Date.now());
  await run(60);
  expect(titles()).toEqual(['Extension Tampered', 'Extension back online', 'Extension Tampered']);
});

test('reopening Chrome gives the extension time to reconnect', async () => {
  await alive(20);
  chrome = false;
  await run(600);
  chrome = true;
  await run(30);
  expect(titles()).toEqual([]);
  await run(30); // still silent → it really is gone
  expect(titles()).toEqual(['Extension Tampered']);
});

test('waking from sleep does not fire before the next heartbeat', async () => {
  await alive(20);
  vi.setSystemTime(Date.now() + 60_000); // the laptop slept: no ticks ran
  await run(10);
  recordHeartbeat(Date.now());
  await run(10);
  expect(titles()).toEqual([]);
});

test('Dev Mode silences the alarm, and turning it off raises it', async () => {
  system.devMode = true;
  recordHeartbeat(Date.now());
  await run(120);
  expect(titles()).toEqual([]);
  system.devMode = false;
  await run(5);
  expect(titles()).toEqual(['Extension Tampered']);
});

test('policy locked → missing fires "Browser policy removed" once', async () => {
  await run(20);
  expect(getPolicyLocked()).toBe(true);
  policies = MISSING;
  await run(60);
  expect(titles()).toEqual(['Browser policy removed']);
  expect(getPolicyLocked()).toBe(false);
  expect(onState).toHaveBeenCalled();
});

test('the same during a graceful pause is silent, also after the pause ends', async () => {
  await run(20);
  system.gracefulPauseUntil = Date.now() + 60_000;
  policies = MISSING;
  await run(180);
  expect(titles()).toEqual([]);
});

test('an unlocked dev machine never raises a policy alert', async () => {
  stop();
  resetTamperForTests();
  policies = MISSING;
  stop = startTamperMonitor({ db, now: () => Date.now(), isChromeRunning: async () => true, readChromePolicies: async () => MISSING, getSystem: () => system });
  await run(120);
  expect(titles()).toEqual([]);
});

test('a failed registry read keeps the last state instead of alarming', async () => {
  await run(20);
  policies = new Error('reg.exe timed out');
  await run(60);
  expect(titles()).toEqual([]);
  expect(getPolicyLocked()).toBe(true);
});

test('stop() clears both intervals', async () => {
  recordHeartbeat(Date.now());
  stop();
  await run(120);
  expect(titles()).toEqual([]);
  expect(vi.getTimerCount()).toBe(0);
});
