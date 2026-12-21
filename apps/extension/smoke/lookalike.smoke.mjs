// Task 4.3 smoke: lookalike / phishing banner, in real Chromium, against the REAL backend and sandbox.
// Usage: npm run build -w apps/extension && npm run smoke:lookalike -w apps/extension
// Starts the backend itself (throwaway database, generated test PIN). Port 4000 must be free.
// All non-local hosts are unresolvable for the browser (the "Airplane Mode" part of the check).
// SHIELDARC_ROOT may point at another checkout that has Lane B's backend (default: this repo).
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
const ROOT = process.env.SHIELDARC_ROOT ?? fileURLToPath(new URL('../../..', import.meta.url));
const SERVER = join(ROOT, 'apps/backend/src/server.ts');
if (!existsSync(SERVER)) { console.error(`${SERVER} not found: this smoke needs Lane B's backend.`); process.exit(2); }
const pwDir = join(process.env.LOCALAPPDATA ?? join(process.env.HOME ?? '', '.cache'), 'ms-playwright');
const EXE = process.env.CHROMIUM_PATH ?? (existsSync(pwDir) ? readdirSync(pwDir).filter((d) => /^chromium-\d+$/.test(d)).sort().reverse()
  .map((d) => join(pwDir, d, 'chrome-win64', 'chrome.exe')).find(existsSync) : undefined);
if (!EXE) { console.error('No Chromium found. Set CHROMIUM_PATH or run: npx playwright-core install chromium'); process.exit(2); }

const API = 'http://127.0.0.1:4000';
const FEED = 'http://social-feed.localhost:4000';
const PIN = String(randomInt(1000, 10000));
const WRONG = PIN === '1111' ? '2222' : '1111';
const DB = join(mkdtempSync(join(tmpdir(), 'sa-la-db-')), 'la.db');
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
  if (!(await until(async () => (await fetch(`${API}/api/system/state`).catch(() => null))?.ok, 20000, 250))) throw new Error('backend did not start');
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

const PHISH = 'http://paypa1.localhost:4000/';
const GOGGLE = 'http://goggle.localhost:4000/';
const alerts = async () => (await api('GET', '/api/alerts')).data ?? [];
const lookAlerts = async () => (await alerts()).filter((a) => a.source === 'lookalike');
const bannerText = (page) => page.evaluate(() => {
  const el = document.querySelector('shieldarc-lookalike');
  return el ? el.getBoundingClientRect().height > 0 && 'present' : null;
});
const shot = join(tmpdir(), 'shieldarc-lookalike.png');

await startBackend();
log('backend up');
const ctx = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), 'sa-la-')), {
  executablePath: EXE, headless: true,
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`,
    '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE *.localhost, EXCLUDE 127.0.0.1'],
});
// A lookalike name with no login form (the sandbox only serves its own pages).
await ctx.route(`${GOGGLE}**`, (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Goggle</title><h1>Search the web</h1>' }));
try {
  let [sw] = ctx.serviceWorkers();
  sw ??= await ctx.waitForEvent('serviceworker', { timeout: 15000 });
  token = (await api('POST', '/api/auth/pin', { pin: PIN })).data?.token ?? '';
  const policy = (await api('GET', '/api/policy')).data;
  const setPolicy = (patch) => api('PATCH', '/api/policy', { ...patch, guards: { ...policy.guards, ...(patch.guards ?? {}) } });
  const reg = () => sw.evaluate(async () => (await chrome.scripting.getRegisteredContentScripts({ ids: ['lookalike'] }))[0] ?? null);
  check('lookalike script registered at runtime (document_end)', (await until(reg, 10000))?.runAt === 'document_end');

  const page = await ctx.newPage();
  const t0 = Date.now();
  await page.goto(PHISH, { waitUntil: 'domcontentloaded' });
  const up = await until(() => bannerText(page), 3000, 20);
  const ms = Date.now() - t0;
  check('paypa1 login page: red banner before anyone types', up === 'present', `${ms} ms after navigation`);
  const txt = await page.evaluate(() => {
    // closed shadow root: read what a person sees via the accessibility tree instead
    return document.querySelector('shieldarc-lookalike') !== null;
  });
  const snap = await page.locator('shieldarc-lookalike').ariaSnapshot().catch(() => '');
  check('banner names the real site: "looks like paypal.com but isn\'t"', /looks like paypal\.com but isn.t/.test(snap) && txt, snap.split('\n')[0]);
  check('banner is announced (role=alert)', /alert/.test(snap));
  await page.screenshot({ path: shot });
  const a1 = await until(async () => (await lookAlerts())[0], 15000);
  check('high "lookalike" alert names host and brand', a1?.severity === 'high' && a1?.detail === 'paypa1.localhost imitates paypal.com' && a1?.site === 'paypa1.localhost', `in the feed ${Date.now() - t0} ms after navigation`);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await until(() => bannerText(page), 3000, 20);
  await sleep(500);
  check('reloading the same site does not alert again', (await lookAlerts()).length === 1);

  await page.locator('shieldarc-lookalike').getByRole('button', { name: 'I understand' }).click();
  check('"I understand" removes the banner', (await bannerText(page)) === null);

  await page.goto(FEED, { waitUntil: 'domcontentloaded' });
  await sleep(800);
  check('a normal site gets no banner', (await bannerText(page)) === null);

  await page.goto(GOGGLE, { waitUntil: 'domcontentloaded' });
  await sleep(800);
  check('lookalike name with nowhere to type, strict off: no banner', (await bannerText(page)) === null);
  await page.evaluate(() => { const i = document.createElement('input'); i.type = 'text'; document.body.append(i); });
  check('any text field added later brings the banner up (fake password boxes count)', (await until(() => bannerText(page), 3000, 20)) === 'present');
  const t1 = Date.now();
  const a2 = await until(async () => (await lookAlerts()).find((a) => a.site === 'goggle.localhost'), 5000, 20);
  check('warm alert reaches the parent feed in < 1 s', !!a2 && Date.now() - t1 < 1000, `${Date.now() - t1} ms after the banner`);

  await setPolicy({ lookalikeStrict: true });
  await sleep(1000);
  await page.goto(GOGGLE, { waitUntil: 'domcontentloaded' });
  check('lookalikeStrict on: banner on every lookalike page', (await until(() => bannerText(page), 3000, 20)) === 'present');
  await setPolicy({ lookalikeStrict: false });

  await setPolicy({ guards: { lookalikeShield: false } });
  const gone = await until(async () => (await reg()) === null, 5000);
  await page.goto(PHISH, { waitUntil: 'domcontentloaded' });
  await sleep(800);
  check('lookalikeShield off: script unregistered, no banner', gone === true && (await bannerText(page)) === null);
  await setPolicy({ guards: { lookalikeShield: true } });
  check('lookalikeShield on again: re-registered', !!(await until(reg, 5000)));
} catch (e) {
  check('smoke ran to the end', false, e.stack ?? String(e));
} finally {
  await ctx.close();
  backend.kill();
}
const failedN = results.filter((r) => r[0] === 'FAIL').length;
console.log(`\n${results.length - failedN}/${results.length} passed · screenshot: ${shot}`);
process.exit(failedN ? 1 : 0);
