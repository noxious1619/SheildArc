import type { Alert, AlertInput } from '@shieldarc/shared';
import { execFile } from 'node:child_process';
import type { DatabaseSync } from 'node:sqlite';
import { addAlert } from './alertsStore';

export const HEARTBEAT_THRESHOLD_MS = 35_000;
export const JUDGE_THRESHOLD_MS = 20_000;
const HEARTBEAT_CHECK_MS = 5_000;
const POLICY_CHECK_MS = 15_000;
/** A gap between checks this long means the laptop was asleep. */
const RESUME_GAP_MS = 3 * HEARTBEAT_CHECK_MS;

export const thresholdMs = (judgeDemoMode: boolean): number => (judgeDemoMode ? JUDGE_THRESHOLD_MS : HEARTBEAT_THRESHOLD_MS);

export function shouldFireTamper(i: {
  chromeRunning: boolean; lastHeartbeatAt: number | null; now: number; thresholdMs: number;
  gracefulPauseUntil: number | null; devMode: boolean; alreadyFired: boolean;
}): boolean {
  return i.chromeRunning
    && i.lastHeartbeatAt !== null
    && i.now - i.lastHeartbeatAt > i.thresholdMs
    && !(i.gracefulPauseUntil !== null && i.gracefulPauseUntil > i.now)
    && !i.devMode
    && !i.alreadyFired;
}

export const parseTasklist = (stdout: string): boolean => /^chrome\.exe\s/im.test(stdout);

/** `    Name    REG_DWORD    0x1` → { Name: 1 }. String values come back as they are. */
export function parseRegQuery(stdout: string): Record<string, string | number> {
  const out: Record<string, string | number> = {};
  for (const line of stdout.split(/\r?\n/)) {
    const m = /^\s+(.+?)\s{2,}(REG_\w+)\s{2,}(.*)$/.exec(line);
    if (m) out[m[1]!] = m[2] === 'REG_DWORD' ? Number(m[3]!.trim()) : m[3]!.trim();
  }
  return out;
}

export interface ChromePolicies {
  incognito: number | null; guest: number | null; safeSearch: number | null;
  blocklistHasExtensions: boolean; edgeBlocked: boolean;
}

/** Pure: the three `reg query` outputs → what `lock.ps1` is expected to have written (Task 3.1). */
export function toChromePolicies(chromeKey: string, chromeBlocklist: string, edgeBlocklist: string): ChromePolicies {
  const c = parseRegQuery(chromeKey);
  const num = (v: string | number | undefined) => (typeof v === 'number' ? v : null);
  return {
    incognito: num(c.IncognitoModeAvailability),
    guest: num(c.BrowserGuestModeEnabled),
    safeSearch: num(c.ForceGoogleSafeSearch),
    blocklistHasExtensions: Object.values(parseRegQuery(chromeBlocklist)).includes('chrome://extensions'),
    edgeBlocked: Object.values(parseRegQuery(edgeBlocklist)).includes('*'),
  };
}

export const isPolicyLocked = (p: ChromePolicies): boolean =>
  p.incognito === 1 && p.guest === 0 && p.safeSearch === 1 && p.blocklistHasExtensions && p.edgeBlocked;

const run = (file: string, args: string[]) => new Promise<string>((resolve, reject) => {
  execFile(file, args, { windowsHide: true, timeout: 5000 }, (err, stdout) => (err ? reject(err) : resolve(stdout)));
});

export async function isChromeRunning(): Promise<boolean> {
  try {
    return parseTasklist(await run('tasklist', ['/FI', 'IMAGENAME eq chrome.exe', '/NH']));
  } catch {
    return false;
  }
}

/** `reg query` exits 1 for a missing key. Any other failure rejects, so it can't pass for "unlocked". */
const regQuery = (key: string) => run('reg', ['query', key]).catch((e: { code?: unknown }) => {
  if (e.code === 1) return '';
  throw e;
});

/** Read only: never writes the registry and needs no admin. */
export async function readChromePolicies(): Promise<ChromePolicies> {
  const chrome = 'HKLM\\SOFTWARE\\Policies\\Google\\Chrome';
  const [key, blocklist, edge] = await Promise.all([
    regQuery(chrome),
    regQuery(`${chrome}\\URLBlocklist`),
    regQuery('HKLM\\SOFTWARE\\Policies\\Microsoft\\Edge\\URLBlocklist'),
  ]);
  return toChromePolicies(key, blocklist, edge);
}

export interface TamperDeps {
  db: DatabaseSync;
  now?: () => number;
  isChromeRunning: () => Promise<boolean>;
  readChromePolicies: () => Promise<ChromePolicies>;
  getSystem: () => { devMode: boolean; judgeDemoMode: boolean; gracefulPauseUntil: number | null };
  onAlert?: (a: Alert) => void;
  /** `extensionOnline` or `policyLocked` changed. */
  onState?: () => void;
}

let lastHeartbeatAt: number | null = null;
let alreadyFired = false;
let policyLocked = false;
let online = false;
let active: TamperDeps | null = null;

export const getLastHeartbeat = (): number | null => lastHeartbeatAt;
export const getPolicyLocked = (): boolean => policyLocked;

export function resetTamperForTests(): void {
  lastHeartbeatAt = null;
  alreadyFired = false;
  policyLocked = false;
  online = false;
  active = null;
}

function raise(deps: TamperDeps, alert: AlertInput): void {
  const stored = addAlert(deps.db, alert);
  deps.onAlert?.(stored);
}

function setOnline(next: boolean): void {
  if (next === online) return;
  online = next;
  active?.onState?.();
}

/** Called for every extension heartbeat (Task 1.6). */
export function recordHeartbeat(now: number): void {
  lastHeartbeatAt = now;
  if (alreadyFired && active) {
    alreadyFired = false;
    raise(active, { severity: 'info', source: 'tamper', title: 'Extension back online', detail: 'The extension is sending heartbeats again.' });
  }
  setOnline(true);
}

export function startTamperMonitor(deps: TamperDeps): () => void {
  active = deps;
  const now = deps.now ?? Date.now;
  // The heartbeat can't be older than this: after sleep or a Chrome restart the extension needs time to reconnect.
  let floor = 0;
  let prevCheck = now();
  let wasRunning: boolean | null = null;
  let checking = false;

  const checkHeartbeat = async () => {
    if (checking) return;
    checking = true;
    try {
      const running = await deps.isChromeRunning();
      if (active !== deps) return;
      const t = now();
      if (t - prevCheck > RESUME_GAP_MS || (running && wasRunning === false)) floor = t;
      prevCheck = t;
      wasRunning = running;

      const sys = deps.getSystem();
      const limit = thresholdMs(sys.judgeDemoMode);
      setOnline(lastHeartbeatAt !== null && t - lastHeartbeatAt <= limit);
      if (shouldFireTamper({
        chromeRunning: running,
        lastHeartbeatAt: lastHeartbeatAt === null ? null : Math.max(lastHeartbeatAt, floor),
        now: t, thresholdMs: limit,
        gracefulPauseUntil: sys.gracefulPauseUntil, devMode: sys.devMode, alreadyFired,
      })) {
        alreadyFired = true;
        raise(deps, {
          severity: 'critical', source: 'tamper', title: 'Extension Tampered',
          detail: `No heartbeat for more than ${limit / 1000} s while Chrome is running.`,
        });
      }
    } finally {
      checking = false;
    }
  };

  const checkPolicies = async () => {
    let locked: boolean;
    try {
      locked = isPolicyLocked(await deps.readChromePolicies());
    } catch (e) {
      console.warn('policy check failed, keeping the last state:', e);
      return;
    }
    if (active !== deps || locked === policyLocked) return;
    policyLocked = locked;
    const sys = deps.getSystem();
    const paused = sys.gracefulPauseUntil !== null && sys.gracefulPauseUntil > now();
    if (!locked && !paused && !sys.devMode) {
      raise(deps, {
        severity: 'critical', source: 'tamper', title: 'Browser policy removed',
        detail: 'The Chrome or Edge lock policies are no longer in the registry.',
      });
    }
    deps.onState?.();
  };

  void checkPolicies();
  const beat = setInterval(() => void checkHeartbeat(), HEARTBEAT_CHECK_MS);
  const policy = setInterval(() => void checkPolicies(), POLICY_CHECK_MS);
  return () => {
    clearInterval(beat);
    clearInterval(policy);
    if (active === deps) active = null;
  };
}
