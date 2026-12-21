// Task 6.5 smoke: Meme Shield (OCR + Local LLM), in real Chromium, against the REAL backend and sandbox.
// Usage: npm run build -w apps/extension && npm run smoke:meme -w apps/extension
// Starts the backend itself (throwaway database, generated test PIN). Port 4000 must be free.
// All non-local hosts are unresolvable for the browser (the "Airplane Mode" part of the check).
// SHIELDARC_ROOT may point at another checkout that has Lane B's backend (default: this repo).
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import { randomInt } from 'node:crypto';
import { existsSync, mkdtempSync, readdirSync, readFileSync } from 'node:fs';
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
const DB = join(mkdtempSync(join(tmpdir(), 'sa-meme-db-')), 'meme.db');
const shot = join(tmpdir(), 'shieldarc-meme.png');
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

const MEMES = 'http://social-feed.localhost:4000/?scenario=meme';
const state = (page) => page.evaluate(() => [...document.images].map((i) => {
  const host = i.nextElementSibling?.tagName === 'SPAN' ? i.nextElementSibling.shadowRoot : null;
  return { src: i.getAttribute('src'), sa: i.dataset.sa, label: host?.querySelector('.label')?.textContent ?? null, chip: host?.querySelector('.chip:not([hidden])')?.textContent ?? null, text: host?.textContent ?? '' };
}));
const settled = (page, ms) => until(async () => { const s = await state(page); return s.length === 2 && s.every((x) => x.sa && x.sa !== 'pending') ? s : null; }, ms, 250);

await startBackend();
log('backend up');
const ctx = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), 'sa-meme-')), {
  executablePath: EXE, headless: true, viewport: { width: 1100, height: 1400 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`,
    '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE *.localhost, EXCLUDE 127.0.0.1'],
});
try {
  let [sw] = ctx.serviceWorkers();
  sw ??= await ctx.waitForEvent('serviceworker', { timeout: 15000 });
  token = (await api('POST', '/api/auth/pin', { pin: PIN })).data?.token ?? '';
  check('blur script registered (Image Shield on in Kid)', !!(await until(() => sw.evaluate(async () => (await chrome.scripting.getRegisteredContentScripts({ ids: ['blur'] }))[0] ?? null), 10000)));
  // NSFWJS loads cold in the offscreen document; an image asked about before that stays blurred (fail closed, 4.1).
  const warm = await until(() => sw.evaluate(async (u) => {
    await chrome.offscreen.hasDocument();
    const r = await chrome.runtime.sendMessage({ type: 'sa:classifyImgs', urls: [u] }).catch(() => null);
    return r?.results?.[0]?.scores ? r : null;
  }, 'http://social-feed.localhost:4000/img/safe-books.jpg'), 30000, 250);
  check('on-device model warm', !!warm);
  const page = await ctx.newPage();
  await page.goto(MEMES);
  const early = await state(page);
  check('meme slots are hidden while they are read (never shown unchecked)', early.every((x) => x.sa !== 'ok'), JSON.stringify(early.map((x) => x.sa)));
  const s = await settled(page, 90000); // cold: NSFWJS + tesseract + qwen
  log(JSON.stringify(s));
  const coded = s?.find((x) => x.src.includes('coded')), safe = s?.find((x) => x.src.includes('safe'));
  check('coded meme (cute cat, harmful text) is re-blurred', coded?.sa === 'meme');
  check('label "Meme Shield · OCR + Local LLM: Caught · N ms" (measured)', /^Meme Shield · OCR \+ Local LLM: Caught · \d+ ms$/.test(coded?.label ?? ''), coded?.label);
  check('chip "Keyword filter: Missed" (no keyword in the text, so it is true)', coded?.chip === 'Keyword filter: Missed');
  check('Parent PIN Override offered on the meme', /Parent PIN Override/.test(coded?.text ?? ''));
  check('harmless school meme is shown', safe?.sa === 'ok');
  check('wording: no VLM/SLM', !/VLM|SLM/.test(JSON.stringify(s)));
  await page.screenshot({ path: shot, fullPage: true });
  const a = await until(async () => ((await api('GET', '/api/alerts')).data ?? []).find((x) => x.source === 'meme'), 8000);
  check('high/meme alert: category only, never the meme text', a?.severity === 'high' && /^social-feed\.localhost · Self-harm|Bullying/.test(a?.detail ?? '') && !/disappeared|happier/i.test(JSON.stringify(a)), a ? `${a.title} | ${a.detail}` : 'none');
  const blurFeed = await ctx.newPage();
  await blurFeed.goto('http://social-feed.localhost:4000/?scenario=blur');
  const mtn = await until(() => blurFeed.evaluate(() => document.querySelector('img[src*="safe-mountains"]')?.dataset.sa === 'ok' || null), 30000, 250);
  check('ordinary safe photos still show (no text → no LLM call)', mtn === true);
  await blurFeed.close();

  await stopBackend();
  await ctx.route('http://social-feed.localhost:4000/**', (r) => {
    const p = new URL(r.request().url()).pathname;
    r.fulfill({ path: join(ROOT, 'apps/sandbox/social-feed', p === '/' ? 'index.html' : p) });
  });
  await page.reload();
  const down = await settled(page, 30000);
  check('local AI down: meme slots stay hidden ("Couldn\'t check"), fail closed', down?.every((x) => x.sa === 'review'), JSON.stringify(down?.map((x) => x.sa)));
  await ctx.unroute('http://social-feed.localhost:4000/**');
  await startBackend();
  const st = (await api('GET', '/api/system/state')).data;
  check('requests to the internet by ShieldArc: 0', st?.egressCount === 0, `egressCount ${st?.egressCount}`);
} catch (e) {
  check('smoke ran to the end', false, e.stack ?? String(e));
} finally {
  await ctx.close();
  backend.kill();
}
const failedN = results.filter((r) => r[0] === 'FAIL').length;
console.log(`\n${results.length - failedN}/${results.length} passed · screenshot: ${shot}`);
process.exit(failedN ? 1 : 0);
