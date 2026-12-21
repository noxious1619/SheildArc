// End-to-end smoke: real Chromium + built extension + the REAL backend (apps/backend), no fake server.
// Usage: npm run build -w apps/extension && npm run smoke:e2e -w apps/extension
// It starts the backend itself with a throwaway database and a generated test PIN, so it never touches
// apps/backend/data. Port 4000 must be free (stop `npm run dev` first). Needs Lane B's backend in the checkout.
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import { randomInt } from 'node:crypto';
import { existsSync, mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertNoOtherShieldArc } from './guard.mjs';
await assertNoOtherShieldArc();

const EXT = fileURLToPath(new URL('../dist', import.meta.url));
const ROOT = fileURLToPath(new URL('../../..', import.meta.url));
const SERVER = join(ROOT, 'apps/backend/src/server.ts');
if (!existsSync(SERVER)) { console.error('apps/backend/src/server.ts not found: this smoke needs Lane B\'s backend.'); process.exit(2); }
const pwDir = join(process.env.LOCALAPPDATA ?? join(process.env.HOME ?? '', '.cache'), 'ms-playwright');
const EXE = process.env.CHROMIUM_PATH ?? (existsSync(pwDir) ? readdirSync(pwDir).filter((d) => /^chromium-\d+$/.test(d)).sort().reverse()
  .map((d) => join(pwDir, d, 'chrome-win64', 'chrome.exe')).find(existsSync) : undefined);
if (!EXE) { console.error('No Chromium found. Set CHROMIUM_PATH or run: npx playwright-core install chromium'); process.exit(2); }

const API = 'http://127.0.0.1:4000';
const EXT_ID = 'bbdcakcggjcjgnaibpnoolnejfeiiedd';
const PIN = String(randomInt(1000, 10000)); // test-only PIN for this throwaway database
const DB = join(mkdtempSync(join(tmpdir(), 'sa-e2e-db-')), 'e2e.db');
const log = (...a) => console.log(`[${(performance.now() / 1000).toFixed(1)}s]`, ...a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (name, ok, extra = '') => { results.push([ok ? 'PASS' : 'FAIL', name, extra]); log(ok ? 'PASS' : 'FAIL', name, extra); };
const until = async (fn, ms, step = 100) => { const t = Date.now(); let v; while (!(v = await fn()) && Date.now() - t < ms) await sleep(step); return v; };

let backend;
async function startBackend() {
  backend = spawn(process.execPath, ['--import', 'tsx', SERVER], {
    cwd: ROOT, env: { ...process.env, SHIELDARC_DB: DB, SHIELDARC_PIN: PIN }, stdio: ['ignore', 'pipe', 'pipe'],
  });
  backend.stderr.on('data', (d) => process.stderr.write(`[backend] ${d}`));
  const up = await until(async () => (await fetch(`${API}/api/system/state`).catch(() => null))?.ok, 20000, 250);
  if (!up) throw new Error('backend did not start on :4000');
}
async function stopBackend() {
  backend.kill();
  await until(async () => !(await fetch(`${API}/api/system/state`).catch(() => null)), 5000);
}
let token = '';
const api = async (method, path, body) => {
  const res = await fetch(`${API}${path}`, {
    method, headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, data: await res.json().catch(() => null) };
};
const state = async () => (await api('GET', '/api/system/state')).data;
const policy = async () => (await api('GET', '/api/policy')).data;

await startBackend();
log('backend up, db', DB);
const ctx = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), 'sa-e2e-')), {
  executablePath: EXE, headless: true, args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`],
});
try {
  let [sw] = ctx.serviceWorkers();
  sw ??= await ctx.waitForEvent('serviceworker', { timeout: 15000 });
  const cachedVersion = () => sw.evaluate(async () => (await chrome.storage.local.get('policy')).policy?.version);

  // Connect: the extension's heartbeat right after its first policy apply makes it "online" well before the 10 s beat
  const t0 = Date.now();
  const online = await until(async () => (await state())?.extensionOnline, 15000, 200);
  check('backend sees the extension online (heartbeat)', online === true, `${Date.now() - t0} ms after launch`);
  // Wait for the policy itself: another ShieldArc (say, the developer's own Chrome) can also report "online" to this backend.
  const want = (await policy()).version;
  await until(async () => (await cachedVersion()) === want, 10000, 200);
  check('extension caches the backend policy', (await cachedVersion()) === want, `v${await cachedVersion()}`);

  // Parent PIN
  const pin = await api('POST', '/api/auth/pin', { pin: PIN });
  token = pin.data?.token ?? '';
  check('parent PIN gives a token', pin.status === 200 && token.length === 64);

  // Kid preset blocks tiktok
  const page = await ctx.newPage();
  const blocked = () => page.url().startsWith(`chrome-extension://${EXT_ID}/blocked.html`);
  await page.goto('https://www.tiktok.com/@someone').catch(() => {});
  check('Kid preset: tiktok.com goes to the block page', blocked(), page.url().slice(0, 100));

  // Sync timing: PATCH → policy broadcast → rules live → extra heartbeat → state.sync
  const patched = await api('PATCH', '/api/policy', { shortsHider: false });
  const synced = await until(async () => { const s = (await state())?.sync; return s?.appliedVersion === patched.data?.version ? s : null; }, 5000);
  check('Chrome sync measured for a PATCH', !!synced && typeof synced.syncMs === 'number' && synced.syncMs < 1000, JSON.stringify(synced));

  // Ask Permission from the block page → pending request on the backend
  await api('POST', '/api/system/judge-demo', { enabled: true }); // a 10 min grant becomes 20 s
  await page.click('[data-reason="ten_mins"]');
  await page.click('#ask');
  const req = await until(async () => (await api('GET', '/api/permissions?status=pending')).data?.find((r) => r.domain === 'tiktok.com'), 5000);
  check('Ask Parent creates a pending request', !!req, JSON.stringify(req));

  // Approve → grant (expiresAt from Judge Mode) → the tab goes back to tiktok
  const tA = Date.now();
  const dec = await api('POST', `/api/permissions/${req?.id}/decision`, { approved: true, extraMin: 10 });
  await page.waitForURL((u) => !u.href.startsWith('chrome-extension://'), { timeout: 8000 }).catch(() => {});
  check('approval reopens tiktok', dec.status === 200 && page.url().startsWith('https://www.tiktok.com/'), `${Date.now() - tA} ms · ${page.url().slice(0, 60)}`);
  const grant = (await policy()).grants.find((g) => g.domain === 'tiktok.com');
  const grantS = grant ? Math.round((Date.parse(grant.expiresAt) - tA) / 1000) : null;
  check('grant expiresAt is ~20 s in Judge Mode', grantS !== null && grantS >= 18 && grantS <= 22, `${grantS} s`);

  // The grant runs out on its own: the open tab goes back to the block page
  await page.waitForURL((u) => u.href.startsWith(`chrome-extension://${EXT_ID}/blocked.html`), { timeout: 30000 }).catch(() => {});
  check('grant lapses → open tab back on the block page', blocked(), `${((Date.now() - tA) / 1000).toFixed(1)} s after approval`);

  // Unblock live from the backend
  const cur = await policy();
  const tU = Date.now();
  await api('PATCH', '/api/policy', { blockedDomains: cur.blockedDomains.map((b) => (b.domain === 'tiktok.com' ? { ...b, enabled: false } : b)) });
  const gone = await until(() => sw.evaluate(async () => !(await chrome.declarativeNetRequest.getDynamicRules())
    .some((r) => r.action.redirect?.regexSubstitution?.includes('d=tiktok.com&'))), 2000, 20);
  check('unblock from the backend removes the rule within 2 s', gone === true, `${Date.now() - tU} ms`);

  // An alert from the extension reaches the backend feed
  const title = `e2e alert ${Date.now()}`;
  await page.goto('https://discord.com/').catch(() => {});
  await page.evaluate((t) => chrome.runtime.sendMessage({ type: 'sa:alert', alert: { severity: 'info', source: 'blur', title: t, detail: 'e2e' } }), title);
  const got = await until(async () => (await api('GET', '/api/alerts')).data?.find((a) => a.title === title), 5000);
  check('extension alert appears in the backend feed', !!got);

  // Fail closed + queued alert keeps its time
  await stopBackend();
  await sleep(1500);
  await page.goto('https://discord.com/').catch(() => {});
  check('backend down → discord still blocked from the cache', blocked());
  const qTitle = `queued ${Date.now()}`;
  const queuedAt = Date.now();
  await page.evaluate((t) => chrome.runtime.sendMessage({ type: 'sa:alert', alert: { severity: 'info', source: 'blur', title: t, detail: 'e2e' } }), qTitle);
  await sleep(3000);
  await startBackend();
  const back = await until(async () => (await state())?.extensionOnline, 15000, 200);
  check('reconnects after the backend restarts', back === true);
  token = (await api('POST', '/api/auth/pin', { pin: PIN })).data?.token ?? ''; // tokens live in memory
  const q = await until(async () => (await api('GET', '/api/alerts')).data?.find((a) => a.title === qTitle), 8000);
  const drift = q ? Date.parse(q.at) - queuedAt : null;
  check('queued alert delivered with its original time', !!q && Math.abs(drift) < 2000, `at drift ${drift} ms`);

  // Reset Demo: demoReset → policy (Kid, higher version) → extension accepts it and tiktok is blocked again
  const reset = await api('POST', '/api/system/reset-demo');
  const after = await policy();
  const accepted = await until(async () => (await cachedVersion()) === after.version, 5000);
  check('Reset Demo: extension takes the re-seeded policy', reset.status === 200 && accepted === true, `v${after.version}, ${reset.data?.ms} ms`);
  await page.goto('https://www.tiktok.com/').catch(() => {});
  check('after Reset Demo tiktok is blocked again', blocked());
  await api('POST', '/api/system/judge-demo', { enabled: false });
} finally {
  await ctx.close().catch(() => {});
  await stopBackend().catch(() => {});
}
const failed = results.filter((x) => x[0] === 'FAIL');
console.log(`\n${results.length - failed.length}/${results.length} end-to-end checks passed`);
process.exit(failed.length ? 1 : 0);
