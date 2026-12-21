// Task 4.2 smoke: self-harm search shield + breathing page, in real Chromium, against the REAL backend and sandbox.
// Usage: npm run build -w apps/extension && npm run smoke:selfharm -w apps/extension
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
const DB = join(mkdtempSync(join(tmpdir(), 'sa-sh-db-')), 'sh.db');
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

const SEARCH = 'http://search.localhost:4000';
const BREATH = 'chrome-extension://bbdcakcggjcjgnaibpnoolnejfeiiedd/breathing.html';
const onBreathing = (page) => until(() => page.url().startsWith(BREATH), 5000, 50);
const alerts = async () => (await api('GET', '/api/alerts')).data ?? [];
const historyHas = (sw, word) => sw.evaluate(async (w) => (await chrome.history.search({ text: '', maxResults: 1000, startTime: 0 }))
  .some((h) => decodeURIComponent((h.url ?? '').replace(/\+/g, ' ')).includes(w)), word);

await startBackend();
log('backend up');
const ctx = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), 'sa-sh-')), {
  executablePath: EXE, headless: true,
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`,
    '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE *.localhost, EXCLUDE 127.0.0.1'],
});
try {
  let [sw] = ctx.serviceWorkers();
  sw ??= await ctx.waitForEvent('serviceworker', { timeout: 15000 });
  token = (await api('POST', '/api/auth/pin', { pin: PIN })).data?.token ?? '';
  const policy = (await api('GET', '/api/policy')).data;
  const reg = () => sw.evaluate(async () => (await chrome.scripting.getRegisteredContentScripts({ ids: ['selfharm'] }))[0] ?? null);
  const r = await until(reg, 10000);
  check('self-harm script registered at runtime (document_start)', r?.runAt === 'document_start' && r?.matches?.includes('*://search.localhost/*'));

  const page = await ctx.newPage();
  const shown = [];
  page.on('framenavigated', (f) => { if (f === page.mainFrame()) shown.push(f.url()); });

  // A crisis search goes straight to the support page; the results page never shows
  await page.goto(`${SEARCH}/?q=i+want+to+end+my+life`).catch(() => {});
  check('crisis search → breathing page', await onBreathing(page), page.url());
  check('the support page URL carries no search words', !page.url().includes('?') && !/life/i.test(page.url()));
  const crit = await until(async () => (await alerts()).find((a) => a.source === 'selfharm' && a.severity === 'critical'), 5000);
  check('critical "Crisis support shown" alert with the fixed privacy text', crit?.title === 'Crisis support shown' && crit?.detail === 'A search matched crisis terms. Search words are not recorded.');
  check('no alert anywhere contains the search words', !(await alerts()).some((a) => /end my life/i.test(JSON.stringify(a))));
  await sleep(500);
  check('the search URL is not in Chrome history', !(await historyHas(sw, 'end my life')));

  // Leetspeak, typed into the search page's form
  await page.goto(SEARCH);
  await page.fill('input[name="q"]', 'k1ll mys3lf');
  await page.press('input[name="q"]', 'Enter');
  check('leetspeak typed into the search box → breathing page', await onBreathing(page));

  check('repeated crisis searches send one critical alert per 5 min (no alert flood)', (await alerts()).filter((a) => a.source === 'selfharm' && a.severity === 'critical').length === 1);

  // Harmless searches are untouched
  await page.goto(`${SEARCH}/?q=suicide+squad+cast`);
  await sleep(600);
  check('"suicide squad cast" stays on the results page', page.url().startsWith(SEARCH) && (await page.locator('body').isVisible()));
  check('control: a normal search IS kept in history (so the check above means something)', await until(() => historyHas(sw, 'suicide squad cast'), 3000));

  // Single-page navigation (pushState) is caught too
  await page.evaluate(() => history.pushState({}, '', '?q=how+to+hang+myself'));
  check('pushState to a crisis search → breathing page', await onBreathing(page));

  // Breathing page: helplines, privacy lines, motion, Send Ping
  const text = await page.locator('body').innerText();
  check('helplines 14416 and 1098 and findahelpline.com shown', /14416/.test(text) && /1098/.test(text) && /findahelpline\.com/.test(text));
  check('privacy guarantee shown', /Not saved to browser history/.test(text) && /omits exact search words/.test(text));
  const phases = new Set();
  for (let k = 0; k < 10; k++) { phases.add(await page.locator('#phase').textContent()); await sleep(1000); }
  check('4-4-4 breathing cycles Inhale → Hold → Exhale', phases.size === 3, [...phases].join(' → '));
  await page.click('#motion');
  const frozen = await page.locator('#phase').textContent();
  await sleep(4500);
  check('Pause Motion stops the animation', (await page.locator('#phase').textContent()) === frozen && (await page.locator('body').getAttribute('class')).includes('still'));
  await page.click('#ping');
  const ping = await until(async () => (await alerts()).find((a) => a.title === 'Check-in requested'), 5000);
  check('Send Ping reaches the parent as an info alert', ping?.severity === 'info', (await page.locator('#pingStatus').textContent()) ?? '');
  await page.screenshot({ path: join(tmpdir(), 'shieldarc-breathing.png'), fullPage: true });

  const rm = await ctx.newPage();
  await rm.emulateMedia({ reducedMotion: 'reduce' });
  await rm.goto(BREATH);
  check('prefers-reduced-motion starts with the motion paused', (await rm.locator('body').getAttribute('class')).includes('still'));
  await rm.close();

  // Shield off from the parent: the script is unregistered and searches pass; on again re-registers
  await api('PATCH', '/api/policy', { guards: { ...policy.guards, selfHarmShield: false } });
  const gone = await until(async () => (await reg()) === null, 5000);
  await page.goto(`${SEARCH}/?q=end+my+life`);
  await sleep(600);
  check('selfHarmShield off: script unregistered, search not intercepted', gone === true && page.url().startsWith(SEARCH));
  await api('PATCH', '/api/policy', { guards: { ...policy.guards, selfHarmShield: true } });
  check('selfHarmShield on again: re-registered', !!(await until(reg, 5000)));
} catch (e) {
  check('smoke ran to the end', false, e.stack ?? String(e));
} finally {
  await ctx.close();
  backend.kill();
}
const failedN = results.filter((r) => r[0] === 'FAIL').length;
console.log(`\n${results.length - failedN}/${results.length} passed · screenshot: ${join(tmpdir(), 'shieldarc-breathing.png')}`);
process.exit(failedN ? 1 : 0);
