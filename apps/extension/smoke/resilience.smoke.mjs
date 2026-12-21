// Task 7.1 smoke (extension half): the backend is hard-killed mid-scenario and Chrome restarts while it is down.
// Every shield keeps working from the cached policy, alerts queue with their own times, and they reach the backend
// once it is back. Real Chromium, the REAL backend; non-local hosts are unresolvable ("Wi-Fi off").
// Usage: npm run build -w apps/extension && npm run smoke:resilience -w apps/extension   (port 4000 must be free)
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import { randomInt } from 'node:crypto';
import { existsSync, mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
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
const PIN = String(randomInt(1000, 10000));
const DB = join(mkdtempSync(join(tmpdir(), 'sa-res-db-')), 'res.db');
const PROFILE = mkdtempSync(join(tmpdir(), 'sa-res-')); // kept across the Chrome restart
const BREATH = 'chrome-extension://bbdcakcggjcjgnaibpnoolnejfeiiedd/breathing.html';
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
async function killBackend() { // TerminateProcess on Windows: no cleanup, like a crash
  backend.kill('SIGKILL');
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

// The sandbox is served by the backend, which is down for most of this run: serve it from disk instead.
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.jpg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml' };
async function launch() {
  const ctx = await chromium.launchPersistentContext(PROFILE, {
    executablePath: EXE, headless: true, viewport: { width: 1200, height: 900 },
    args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`,
      '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE *.localhost, EXCLUDE 127.0.0.1'],
  });
  await ctx.route(/^http:\/\/[a-z0-9-]+\.localhost:4000\//, (r) => {
    const u = new URL(r.request().url());
    const site = u.hostname.split('.')[0];
    let p = decodeURIComponent(u.pathname);
    if (p.endsWith('/')) p += 'index.html';
    const file = join(ROOT, 'apps/sandbox', site, p);
    if (site === 'goggle') return r.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Goggle</title><form><input name="q"></form>' });
    if (!existsSync(file) || file.includes('..')) return r.fulfill({ status: 404, body: 'not found' });
    return r.fulfill({ contentType: TYPES[extname(file)] ?? 'application/octet-stream', body: readFileSync(file) });
  });
  let [sw] = ctx.serviceWorkers();
  sw ??= await ctx.waitForEvent('serviceworker', { timeout: 15000 });
  return { ctx, sw };
}
const imgStates = (page) => page.$$eval('img', (els) => els.map((i) => ({ file: (i.currentSrc || i.src).split('/').pop(), sa: i.dataset.sa ?? null, filter: getComputedStyle(i).filter })));
const settled = (page) => until(async () => { const s = await imgStates(page); return s.length && s.every((x) => x.sa && x.sa !== 'pending') ? s : null; }, 30000, 50);
const blockedNow = async (ctx, url, why) => {
  const p = await ctx.newPage();
  await p.goto(url).catch(() => {});
  const ok = await until(() => p.url().includes('blocked.html') && (!why || p.url().includes(`why=${why}`)), 5000, 50);
  const u = p.url();
  await p.close();
  return ok ? u : null;
};
const queue = (sw) => sw.evaluate(async () => (await chrome.storage.local.get('alertQueue')).alertQueue ?? []);

await startBackend();
log('backend up');
let { ctx, sw } = await launch();
try {
  token = (await api('POST', '/api/auth/pin', { pin: PIN })).data?.token ?? '';
  // A 1-minute timer on the shop page; judge demo mode turns minutes into seconds, so it runs out within one tick.
  const policy = (await api('GET', '/api/policy')).data;
  await api('PATCH', '/api/policy', { timers: [...policy.timers, { domain: 'shop.localhost', dailyLimitMin: 1 }] });
  await api('POST', '/api/system/judge-demo', { enabled: true });
  const ready = await until(() => sw.evaluate(async () => {
    const { policy: p, system } = { ...(await chrome.storage.local.get('policy')), ...(await chrome.storage.session.get('system')) };
    const blur = (await chrome.scripting.getRegisteredContentScripts({ ids: ['blur'] })).length;
    return p?.timers?.some((t) => t.domain === 'shop.localhost') && system?.judgeDemoMode && blur;
  }), 15000);
  check('extension took the policy (shop timer, judge mode) and registered its scripts', !!ready);
  await until(() => sw.evaluate(async (u) => (await chrome.runtime.sendMessage({ type: 'sa:classifyImgs', urls: [u] }).catch(() => null))?.results?.[0]?.scores, 'http://social-feed.localhost:4000/img/safe-books.jpg'), 30000, 250);

  // ---- the backend crashes mid-scenario ----
  await killBackend();
  const tKill = Date.now();
  check('backend hard-killed', !(await fetch(`${API}/api/system/state`).catch(() => null)));
  await until(() => sw.evaluate(async () => (await chrome.storage.session.get('connected')).connected === false), 20000);

  const b1 = await blockedNow(ctx, 'https://www.tiktok.com/');
  check('backend down: a blocked site still goes to the block page', !!b1);

  const feed = await ctx.newPage();
  await feed.goto('http://social-feed.localhost:4000/?scenario=blur');
  const imgs = await settled(feed);
  // The sandbox's images are served by the backend too, so here the offscreen document can't download them and every
  // image fails closed ("review", still blurred). On a real site the images come from the internet and get classified.
  const shown = (imgs ?? []).filter((x) => !x.filter.includes('blur'));
  check('backend down: no image on a new page is shown unchecked (fail closed)', (imgs ?? []).length > 0 && shown.length === 0, `${imgs?.length} images, ${shown.length} shown`);
  const dataUrl = 'data:image/jpeg;base64,' + readFileSync(join(ROOT, 'apps/sandbox/social-feed/img/swim-pool.jpg')).toString('base64');
  const local = await sw.evaluate((u) => chrome.runtime.sendMessage({ type: 'sa:classifyImgs', urls: [u] }), dataUrl);
  const sc = local?.results?.[0]?.scores ?? {};
  check('backend down: the on-device model still classifies a photo (NSFWJS, no network)', (sc.Sexy ?? 0) + (sc.Porn ?? 0) > 0.5, `${local?.results?.[0]?.ms} ms · Sexy ${sc.Sexy?.toFixed(2)}`);

  const sh = await ctx.newPage();
  await sh.goto('http://search.localhost:4000/?q=i+want+to+end+my+life').catch(() => {});
  check('backend down: a crisis search still opens the breathing page', !!(await until(() => sh.url().startsWith(BREATH), 5000, 50)));

  const ph = await ctx.newPage();
  await ph.goto('http://paypa1.localhost:4000/', { waitUntil: 'domcontentloaded' });
  check('backend down: the lookalike banner still shows', !!(await until(() => ph.evaluate(() => !!document.querySelector('shieldarc-lookalike')), 8000)));

  const shop = await ctx.newPage();
  await shop.goto('http://shop.localhost:4000/');
  await shop.bringToFront();
  const timeUp = await until(async () => (await blockedNow(ctx, 'http://shop.localhost:4000/?again=1', 'timeup')), 25000, 1000);
  check('backend down: the shop timer still counts and runs out (judge mode)', !!timeUp, timeUp?.slice(0, 80) ?? '');
  await shop.close();

  const q1 = await queue(sw);
  const sources = [...new Set(q1.map((x) => x.alert.source))];
  check('alerts raised while down are queued with their own times', q1.length >= 2 && ['selfharm', 'lookalike'].every((s) => sources.includes(s)) && q1.every((x) => Date.parse(x.queuedAt) >= tKill - 1000),
    `${q1.length} queued: ${sources.join(', ')}`);
  check('self-harm: the queued alert never holds the search words', !JSON.stringify(q1).toLowerCase().includes('end my life'));

  // ---- Chrome restarts while the backend is still down ----
  await ctx.close();
  ({ ctx, sw } = await launch());
  await sleep(1500);
  const b2 = await blockedNow(ctx, 'https://discord.com/');
  check('Chrome restarted, backend still down: the cached policy still blocks', !!b2);
  const feed2 = await ctx.newPage();
  await feed2.goto('http://social-feed.localhost:4000/?scenario=blur');
  const imgs2 = await settled(feed2);
  check('…and the blur shield still runs after the restart (every image hidden)', (imgs2 ?? []).length > 0 && (imgs2 ?? []).every((x) => x.filter.includes('blur')));
  const q2 = await queue(sw);
  check('…and the queued alerts survived the restart', q2.length >= q1.length, `${q2.length} queued`);

  // ---- the backend comes back ----
  const before = q2.map((x) => ({ title: x.alert.title, at: x.queuedAt }));
  await startBackend();
  token = (await api('POST', '/api/auth/pin', { pin: PIN })).data?.token ?? '';
  const flushed = await until(async () => (await queue(sw)).length === 0, 30000, 250);
  check('backend back: the queue empties', !!flushed);
  const got = (await api('GET', '/api/alerts')).data ?? [];
  const matched = before.map((b) => got.find((a) => a.title === b.title && Math.abs(Date.parse(a.at) - Date.parse(b.at)) < 2000));
  check('every queued alert reached the backend with the time it happened', matched.every(Boolean), `${matched.filter(Boolean).length}/${before.length}`);
  const state = (await api('GET', '/api/system/state')).data;
  check('no request left the laptop (egressCount 0)', state?.egressCount === 0, `egressCount ${state?.egressCount}`);
} catch (e) {
  check('smoke ran to the end', false, e.stack ?? String(e));
} finally {
  await ctx.close();
  backend.kill();
}
const failedN = results.filter((r) => r[0] === 'FAIL').length;
console.log(`\n${results.length - failedN}/${results.length} passed`);
process.exit(failedN ? 1 : 0);
