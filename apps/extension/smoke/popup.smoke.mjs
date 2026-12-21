// Task 2.6 smoke: toolbar popup and X-Ray HUD, in real Chromium, against the REAL backend and sandbox.
// Usage: npm run build -w apps/extension && npm run smoke:popup -w apps/extension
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
const DB = join(mkdtempSync(join(tmpdir(), 'sa-pop-db-')), 'pop.db');
const shot = join(tmpdir(), 'shieldarc-popup.png');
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

const imgStates = (page) => page.$$eval('img', (els) => els.map((i) => ({ file: (i.currentSrc || i.src).split('/').pop(), sa: i.dataset.sa ?? null })));
const settled = (page) => until(async () => { const s = await imgStates(page); return s.length && s.every((x) => x.sa && x.sa !== 'pending') ? s : null; }, 20000, 50);
async function typePin(win, pin) {
  for (const d of pin) await win.locator(`.pad button[data-k="${d}"]`).click();
  await win.locator('#go').click();
}
const guardInSw = (sw, g) => sw.evaluate(async (k) => (await chrome.storage.local.get('policy')).policy.guards[k], g);

await startBackend();
log('backend up');
const ctx = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), 'sa-pop-')), {
  executablePath: EXE, headless: true, viewport: { width: 1200, height: 900 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`,
    '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE *.localhost, EXCLUDE 127.0.0.1'],
});
try {
  let [sw] = ctx.serviceWorkers();
  sw ??= await ctx.waitForEvent('serviceworker', { timeout: 15000 });
  token = (await api('POST', '/api/auth/pin', { pin: PIN })).data?.token ?? '';
  const action = await sw.evaluate(() => chrome.runtime.getManifest().action);
  check('toolbar action opens popup.html', action?.default_popup === 'popup.html');

  // The blur script is registered at runtime and the model loads cold: wait for both before opening the feed.
  await until(() => sw.evaluate(async () => (await chrome.scripting.getRegisteredContentScripts({ ids: ['blur'] }))[0] ?? null), 10000);
  await until(() => sw.evaluate(async (u) => {
    const r = await chrome.runtime.sendMessage({ type: 'sa:classifyImgs', urls: [u] }).catch(() => null);
    return r?.results?.[0]?.scores ? r : null;
  }, `${FEED}/img/safe-books.jpg`), 30000, 250);
  const page = await ctx.newPage();
  await page.goto(`${FEED}/?scenario=blur`);
  const imgs = await settled(page);
  // The toolbar popup can't be clicked headless: open the same page as its own window (it reads the browser window's active tab).
  const openPopup = async () => {
    const [p] = await Promise.all([ctx.waitForEvent('page'), sw.evaluate(() => chrome.windows.create({ url: chrome.runtime.getURL('popup.html'), type: 'popup', width: 400, height: 760 }))]);
    await p.waitForFunction(() => document.getElementById('preset').textContent !== '…');
    return p;
  };
  let pop = await openPopup();
  const txt = async () => (await pop.textContent('body')).replace(/\s+/g, ' ');
  await until(async () => /Local · Protected/.test(await txt()), 10000);
  const t = await txt();
  check('status: Local · Protected; Kid Mode; 5/6 Guards Active', /Local · Protected/.test(t) && /Kid Mode/.test(t) && /5\/6 Guards Active/.test(t));
  check('screen time: 30m left on instagram.com (no usage yet)', (await pop.textContent('#left')) === '30m' && (await pop.textContent('#timerSite')) === 'instagram.com');
  const toggles = await pop.$$eval('.tg', (b) => b.map((x) => `${x.querySelector('b').textContent}:${x.getAttribute('aria-checked')}`));
  check('4 quick toggles mirror the policy', JSON.stringify(toggles) === JSON.stringify(['Reality Lens:false', 'Pre-Paint Blur:true', 'AI Chat Guard:true', 'Anti-Doxxing:true']), toggles.join(' '));
  const rows = await pop.$$eval('#images li:not(.empty)', (l) => l.map((x) => [x.querySelector('.nm div').textContent, x.querySelector('.b').textContent, x.querySelector('small').textContent]));
  const unsafeFiles = imgs.filter((x) => x.sa === 'unsafe').map((x) => x.file);
  const blurredRows = rows.filter((r) => r[1] === 'Blurred');
  check('X-Ray: counts every checked image on this tab, shows the 5 newest, hidden ones say Blurred',
    rows.length === Math.min(5, imgs.length) && blurredRows.every((r) => unsafeFiles.includes(r[0])) && rows.every((r) => r[1] === (unsafeFiles.includes(r[0]) ? 'Blurred' : 'Safe'))
    && (await pop.textContent('#tabTitle')).includes(`(${imgs.length} images)`) && (imgs.length <= 5 || (await pop.textContent('#images')).includes(`+${imgs.length - 5} more`)),
    `${imgs.length} checked · ${rows.length} shown · ${unsafeFiles.length} blurred`);
  check('X-Ray rows show measured ms and the model, never a thumbnail', rows.every((r) => /^\d+ ms · NSFWJS$/.test(r[2])) && (await pop.$$('img')).length === 0, rows[0]?.join(' | '));
  const avg = await pop.textContent('#avg');
  check('local inference avg is measured', /^\d+ ms$/.test(avg), avg);
  check('"Requests to the internet by ShieldArc: 0" (backend egressCount)', /Requests to the internet by ShieldArc: 0/.test(t));
  check('wording: "Zero content uploaded…", no VLM/SLM/ONNX/WASM/0 bytes',
    /Zero content uploaded: no raw images, chats or browsing history ever leave the laptop\./.test(t) && !/VLM|SLM|0 B\b|0 bytes|ONNX|WASM/i.test(t));
  await pop.screenshot({ path: shot, fullPage: true });

  // Usage and a grant change what's left (live, through storage.onChanged)
  const today = await sw.evaluate(() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; });
  await sw.evaluate((k) => chrome.storage.local.set({ usage: { [k]: { 'instagram.com': 16 * 60 } } }), today);
  check('16 min used → 14m left (live update)', !!(await until(async () => (await pop.textContent('#left')) === '14m', 5000)));
  await api('POST', '/api/policy/grant', { domain: 'instagram.com', extraMin: 10 });
  check('+10 min grant → 24m left and "+10m granted"',
    !!(await until(async () => (await pop.textContent('#left')) === '24m' && !(await pop.$eval('#grant', (g) => g.hidden)), 8000)), await pop.textContent('#grant'));

  // Quick toggle: opens the PIN window; wrong PIN changes nothing; right PIN PATCHes through the backend
  const [win] = await Promise.all([ctx.waitForEvent('page'), pop.locator('.tg', { hasText: 'Reality Lens' }).click()]);
  await win.waitForLoadState();
  await win.waitForFunction(() => document.getElementById('what').textContent.startsWith('Turn'));
  check('a toggle opens the Parent PIN window, popup closes',
    win.url().includes('/pin.html#for=guard&guard=realityLens&on=1') && pop.isClosed() && /Turn Reality Lens on/.test(await win.textContent('#what')), await win.textContent('#what'));
  await typePin(win, WRONG);
  await until(async () => /Wrong PIN/.test(await win.textContent('#status')), 5000);
  check('wrong PIN: refused, guard unchanged', (await api('GET', '/api/policy')).data.guards.realityLens === false);
  const t0 = Date.now();
  await typePin(win, PIN);
  const applied = await until(async () => (await guardInSw(sw, 'realityLens')) === true, 5000);
  const ms = Date.now() - t0;
  check('right PIN: backend turns Reality Lens on, the extension gets it',
    !!applied && (await api('GET', '/api/policy')).data.guards.realityLens === true && !!(await until(() => win.isClosed(), 3000)), `${ms} ms PIN → policy in the SW`);
  pop = await openPopup();
  check('popup now shows 6/6 Guards Active', !!(await until(async () => /6\/6 Guards Active/.test(await txt()), 5000)));
  const syncTxt = await pop.textContent('#sync');
  check('sync label is the backend-measured value (or hidden)', /^Sync \d+ ms$/.test(syncTxt) || syncTxt === '', syncTxt);
  const ledger = JSON.stringify((await api('GET', '/api/ledger')).data ?? '');
  check('the change is in the parent\'s ledger', /realityLens|policy/i.test(ledger));

  // A web page can't open the guard PIN window
  const before = ctx.pages().length;
  await page.evaluate(() => { try { chrome.runtime.sendMessage('x', { type: 'sa:openGuardPin', guard: 'imageShield', on: false }); } catch { /* no API */ } });
  await sleep(500);
  check('a web page cannot ask for a guard change', ctx.pages().length === before);

  // Backend down: Offline, rules still enforced; a toggle can't be applied
  await stopBackend();
  check('backend down: popup says Offline · rules still enforced', !!(await until(async () => /Offline · rules still enforced/.test(await txt()), 20000)));
  const [win2] = await Promise.all([ctx.waitForEvent('page'), pop.locator('.tg', { hasText: 'Pre-Paint Blur' }).click()]);
  await win2.waitForLoadState();
  await typePin(win2, PIN);
  const offMsg = await until(async () => { const s = await win2.textContent('#status'); return /offline/i.test(s) ? s : null; }, 8000);
  check('…a toggle while offline changes nothing ("Nothing was changed.")',
    !!offMsg && /Nothing was changed/.test(offMsg) && (await guardInSw(sw, 'imageShield')) === true, offMsg ?? '');
  await win2.close();
} catch (e) {
  check('smoke ran to the end', false, e.stack ?? String(e));
} finally {
  await ctx.close();
  backend.kill();
}
const failedN = results.filter((r) => r[0] === 'FAIL').length;
console.log(`\n${results.length - failedN}/${results.length} passed · screenshot: ${shot}`);
process.exit(failedN ? 1 : 0);
