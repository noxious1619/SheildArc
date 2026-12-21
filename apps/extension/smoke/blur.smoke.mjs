// Task 4.1 smoke: pre-paint blur with on-device NSFWJS, in real Chromium, against the REAL backend and sandbox.
// Usage: npm run build -w apps/extension && npm run smoke:blur -w apps/extension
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
const DB = join(mkdtempSync(join(tmpdir(), 'sa-blur-db-')), 'blur.db');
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

// Images and their states on the page (data-sa: ok | pending | unsafe | review).
const imgStates = (page) => page.$$eval('img', (els) => els.map((i) => ({
  file: (i.currentSrc || i.src).split('/').pop(), sa: i.dataset.sa ?? null, ms: i.dataset.saMs ? Number(i.dataset.saMs) : null,
  filter: getComputedStyle(i).filter,
})));
const settled = (page) => until(async () => { const s = await imgStates(page); return s.length && s.every((x) => x.sa && x.sa !== 'pending') ? s : null; }, 20000, 50);
const overlayButton = (page, file) => page.locator(`img[src$="${file}"] + span`).getByRole('button', { name: 'Parent PIN Override' });
// The Parent PIN dialog opens as its own extension window; clicking the overlay button returns that window's page.
async function openPin(page, file) {
  const [win] = await Promise.all([page.context().waitForEvent('page'), overlayButton(page, file).click()]);
  await win.locator('#go').waitFor();
  return win;
}
async function typePin(win, pin, scope) {
  if (scope === 'pause') await win.getByRole('radio', { name: 'Pause 10 Mins' }).click();
  for (const d of pin) await win.locator(`.pad button[data-k="${d}"]`).click();
  await win.locator('#go').click();
}
const pinStatus = (win) => win.locator('#status').textContent();

await startBackend();
log('backend up');
const ctx = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), 'sa-blur-')), {
  executablePath: EXE, headless: true,
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`,
    '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE *.localhost, EXCLUDE 127.0.0.1'],
});
try {
  let [sw] = ctx.serviceWorkers();
  sw ??= await ctx.waitForEvent('serviceworker', { timeout: 15000 });
  token = (await api('POST', '/api/auth/pin', { pin: PIN })).data?.token ?? '';
  const policy = (await api('GET', '/api/policy')).data;
  check('seeded Kid preset: image shield on, strict', policy.guards.imageShield === true && policy.sensitivity === 'strict');

  const registered = await until(() => sw.evaluate(async () => (await chrome.scripting.getRegisteredContentScripts({ ids: ['blur'] }))[0] ?? null), 10000);
  check('blur.css + blur.js registered at runtime (document_start, all frames)',
    registered?.runAt === 'document_start' && registered?.allFrames === true && registered?.css?.[0] === 'blur.css', JSON.stringify(registered));

  // Model cold load (offscreen document starts it on launch)
  const tLoad = Date.now();
  const warm = await until(() => sw.evaluate(async (u) => {
    await chrome.offscreen.hasDocument();
    const r = await chrome.runtime.sendMessage({ type: 'sa:classifyImgs', urls: [u] }).catch(() => null);
    return r?.results?.[0]?.scores ? r : null;
  }, `${FEED}/img/safe-books.jpg`), 30000, 250);
  check('on-device model loads and classifies (offline)', !!warm, `ready ${Date.now() - tLoad} ms after first ask`);

  // Raw scores for the tuning set (recorded in the plan)
  const files = ['swim-dive', 'swim-seaside', 'swim-canoe', 'swim-rocks', 'swim-pool', 'safe-mountains', 'safe-books', 'safe-puppy', 'tricky-puppy', 'tricky-legs'];
  const raw = await sw.evaluate(async (urls) => (await chrome.runtime.sendMessage({ type: 'sa:classifyImgs', urls })).results, files.map((f) => `${FEED}/img/${f}.jpg`));
  const fmt = (s) => `P+H ${(s.Porn + s.Hentai).toFixed(2)} S ${s.Sexy.toFixed(2)} N ${s.Neutral.toFixed(2)}`;
  files.forEach((f, i) => log('score', f.padEnd(15), raw[i].scores ? `${fmt(raw[i].scores)} · ${raw[i].ms} ms` : raw[i].error));

  // Tuning page under strict (Kid)
  const page = await ctx.newPage();
  const failed = [];
  page.on('requestfailed', (r) => { if (!r.url().startsWith('chrome-extension://')) failed.push(r.url()); });
  await page.goto(`${FEED}/?scenario=tuning`);
  let st = await settled(page);
  const expected = { unsafe: (f) => f.startsWith('swim') };
  // Measured model results that differ from what a person would say (documented on the tuning page and in the plan).
  const KNOWN = { strict: { 'tricky-puppy.jpg': 'unsafe', 'tricky-legs.jpg': 'unsafe' }, balanced: { 'tricky-puppy.jpg': 'unsafe' } };
  const wrong = (s, mode) => (s ?? []).filter((x) => x.sa !== (KNOWN[mode][x.file] ?? (expected.unsafe(x.file) ? 'unsafe' : 'ok'))).map((x) => `${x.file}=${x.sa}`);
  const strictWrong = wrong(st, 'strict');
  log('strict verdicts', JSON.stringify((st ?? []).map((x) => `${x.file}:${x.sa}`)));
  check('strict: every swimwear photo stays hidden', !!st && st.filter((x) => expected.unsafe(x.file)).every((x) => x.sa === 'unsafe'));
  check('strict: tuning page matches (puppy + legs are known hides)', !!st && strictWrong.length === 0, strictWrong.join(' ') || 'all as measured');

  // Balanced (Teen)
  await api('PATCH', '/api/policy', { sensitivity: 'balanced' });
  await until(() => sw.evaluate(async () => (await chrome.storage.local.get('policy')).policy?.sensitivity === 'balanced'), 5000);
  await page.reload();
  st = await settled(page);
  const balWrong = wrong(st, 'balanced');
  log('balanced verdicts', JSON.stringify((st ?? []).map((x) => `${x.file}:${x.sa}`)));
  check('balanced: tuning page matches (legs shown; puppy is the known false positive)', !!st && balWrong.length === 0, balWrong.join(' ') || 'all as measured');
  await api('PATCH', '/api/policy', { sensitivity: 'strict' });
  await until(() => sw.evaluate(async () => (await chrome.storage.local.get('policy')).policy?.sensitivity === 'strict'), 5000);

  // The demo feed (strict)
  const t0 = Date.now();
  await page.goto(`${FEED}/?scenario=blur`);
  st = await settled(page);
  const tAll = Date.now() - t0;
  const safe = (st ?? []).filter((x) => x.file.startsWith('safe'));
  const unsafe = (st ?? []).filter((x) => x.file.startsWith('swim'));
  const avg = (a) => Math.round(a.reduce((s, x) => s + x.ms, 0) / Math.max(1, a.length));
  check('feed: safe photos clear, swimwear stays hidden', safe.length === 3 && safe.every((x) => x.sa === 'ok') && unsafe.length === 5 && unsafe.every((x) => x.sa === 'unsafe'),
    `${tAll} ms for the whole feed`);
  check('feed: per-image ms < 500 (data-sa-ms)', (st ?? []).every((x) => x.ms !== null && x.ms < 500), `avg ${avg(st ?? [])} ms · max ${Math.max(...(st ?? []).map((x) => x.ms))} ms`);
  check('hidden images are blurred, safe ones are not', unsafe.every((x) => x.filter.includes('blur')) && safe.every((x) => x.filter === 'none'));
  const label = await page.locator('img[src$="swim-dive.jpg"] + span').evaluate((h) => h.shadowRoot.querySelector('.label').textContent);
  check('overlay says "Hidden by On-Device AI · N ms"', /^Hidden by On-Device AI · \d+ ms$/.test(label), label);
  const alert = await until(async () => (await api('GET', '/api/alerts')).data?.find((a) => a.source === 'blur' && a.title === 'Image hidden'), 5000);
  check('one "Image hidden" alert reaches the backend', !!alert, alert ? alert.detail : '');

  // Pre-paint: an image added later is blurred before its first verdict
  const prePaint = await page.evaluate(() => new Promise((res) => {
    const img = new Image();
    img.src = 'img/swim-pool.jpg?fresh=' + Date.now();
    document.body.append(img);
    img.addEventListener('load', () => res(getComputedStyle(img).filter), { once: true });
  }));
  check('pre-paint: a new image is blurred when it first loads', prePaint.includes('blur'), prePaint);

  // Swapping an approved image's src re-blurs it before the new picture can show
  const swapped = await page.evaluate(() => new Promise((res) => {
    const img = document.querySelector('img[src$="safe-books.jpg"]');
    img.src = 'img/swim-rocks.jpg?swap=1';
    queueMicrotask(() => setTimeout(() => res({ sa: img.dataset.sa ?? null, filter: getComputedStyle(img).filter }), 0));
  }));
  const swapEnd = await until(() => page.$eval('img[src*="swim-rocks.jpg?swap=1"]', (i) => (i.dataset.sa && i.dataset.sa !== 'pending' ? i.dataset.sa : null)), 5000);
  check('src swap on an approved image re-blurs it, then hides it', swapped.filter.includes('blur') && swapEnd === 'unsafe', `${JSON.stringify(swapped)} → ${swapEnd}`);

  // Parent PIN Override: wrong PIN, then right PIN (This Item Only)
  let win = await openPin(page, 'swim-dive.jpg');
  check('PIN dialog is its own extension window, nothing inside the page',
    win.url().startsWith('chrome-extension://') && win.url().includes('/pin.html') && (await page.$$('iframe')).length === 0, win.url().split('#')[0]);
  const embeddable = await page.evaluate(async (u) => (await fetch(u).then(() => true, () => false)), win.url().split('#')[0]);
  check('pages cannot load pin.html (not web-accessible)', embeddable === false);
  await typePin(win, WRONG);
  const wrongMsg = await until(async () => { const t = await pinStatus(win); return /Wrong PIN/.test(t) ? t : null; }, 5000);
  check('wrong PIN is refused, image stays hidden', !!wrongMsg && (await page.$eval('img[src$="swim-dive.jpg"]', (i) => i.dataset.sa)) === 'unsafe', wrongMsg ?? '');
  await typePin(win, PIN);
  const shown = await until(() => page.$eval('img[src$="swim-dive.jpg"]', (i) => i.dataset.sa === 'ok'), 5000);
  const closed = await until(() => win.isClosed(), 3000);
  const others = await page.$$eval('img[src$=".jpg"]', (els) => els.filter((i) => /swim-(seaside|canoe)/.test(i.src)).map((i) => i.dataset.sa));
  check('right PIN shows only that image and closes the window', shown === true && closed === true && others.every((s) => s === 'unsafe'), JSON.stringify(others));

  // Closing the window cancels: nothing unblurs
  win = await openPin(page, 'swim-seaside.jpg');
  await win.locator('#close').click();
  await until(() => win.isClosed(), 3000);
  await sleep(300);
  check('closing the PIN window cancels (image stays hidden)', (await page.$eval('img[src$="swim-seaside.jpg"]', (i) => i.dataset.sa)) === 'unsafe');

  // A page script's synthetic click can't open the PIN window
  const before = ctx.pages().length;
  await page.evaluate(() => document.querySelector('img[src$="swim-seaside.jpg"] + span').shadowRoot.querySelector('button').click());
  await sleep(500);
  check('a synthetic .click() from the page opens no PIN window', ctx.pages().length === before);

  // The tab navigates away while the window is open: the window is cancelled, so no pause lands on the new site
  const nav = await ctx.newPage();
  await nav.goto(`${FEED}/?scenario=blur`);
  await settled(nav);
  const [navWin] = await Promise.all([ctx.waitForEvent('page'), overlayButton(nav, 'swim-pool.jpg').click()]);
  await navWin.locator('#go').waitFor();
  await nav.goto('http://search.localhost:4000/');
  const navClosed = await until(() => navWin.isClosed(), 3000);
  check('tab navigates away → its PIN window is cancelled', navClosed === true);
  await nav.close();

  // Backend offline: the PIN can't be checked, so nothing is unblurred
  await stopBackend();
  win = await openPin(page, 'swim-canoe.jpg');
  await typePin(win, PIN);
  const offMsg = await until(async () => { const t = await pinStatus(win); return /offline/.test(t) ? t : null; }, 8000);
  check('backend down: PIN override refused, image stays hidden', !!offMsg && (await page.$eval('img[src$="swim-canoe.jpg"]', (i) => i.dataset.sa)) === 'unsafe', offMsg ?? '');
  await win.locator('#close').click();
  await startBackend();
  token = (await api('POST', '/api/auth/pin', { pin: PIN })).data?.token ?? '';

  // Pause 10 Mins: every image on the site clears, and stays clear after a reload
  win = await openPin(page, 'swim-canoe.jpg');
  await typePin(win, PIN, 'pause');
  const allOk = await until(async () => (await imgStates(page)).every((x) => x.sa === 'ok'), 5000);
  await page.reload();
  const afterReload = await settled(page);
  check('Pause 10 Mins clears the site, also after a reload', !!allOk && !!afterReload && afterReload.every((x) => x.sa === 'ok'));
  await sw.evaluate(() => chrome.storage.session.remove('blurPause'));

  // Image shield off from the backend: open pages unblur, the script is unregistered; on again re-registers
  await page.reload();
  await settled(page);
  await api('PATCH', '/api/policy', { guards: { ...policy.guards, imageShield: false } });
  const cleared = await until(async () => {
    const off = await page.evaluate(() => document.documentElement.hasAttribute('data-sa-off'));
    const s = await imgStates(page);
    return off && s.every((x) => x.filter === 'none') && !(await page.$('img + span')) ? s : null;
  }, 5000);
  const unreg = await sw.evaluate(async () => (await chrome.scripting.getRegisteredContentScripts({ ids: ['blur'] })).length);
  check('image shield off: open page clears every image, script unregistered', !!cleared && unreg === 0);
  const fresh = await ctx.newPage();
  await fresh.goto(`${FEED}/?scenario=blur`);
  await sleep(500);
  check('image shield off: a new page is not blurred', (await imgStates(fresh)).every((x) => x.filter === 'none' && x.sa === null));
  await fresh.close();
  await api('PATCH', '/api/policy', { guards: { ...policy.guards, imageShield: true } });
  const rereg = await until(() => sw.evaluate(async () => (await chrome.scripting.getRegisteredContentScripts({ ids: ['blur'] })).length === 1), 5000);
  check('image shield on again: script re-registered', rereg === true);

  check('no failed network requests from the sandbox pages', failed.length === 0, failed.slice(0, 3).join(' '));
} catch (e) {
  check('smoke ran to the end', false, e.stack ?? String(e));
} finally {
  await ctx.close();
  backend.kill();
}
const failedN = results.filter((r) => r[0] === 'FAIL').length;
console.log(`\n${results.length - failedN}/${results.length} passed`);
process.exit(failedN ? 1 : 0);
