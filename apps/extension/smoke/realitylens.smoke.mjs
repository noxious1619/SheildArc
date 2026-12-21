// Task 6.4 smoke: Reality Lens dark-pattern callouts, in real Chromium, against the REAL backend and sandbox.
// Usage: npm run build -w apps/extension && npm run smoke:realitylens -w apps/extension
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
const DB = join(mkdtempSync(join(tmpdir(), 'sa-lens-db-')), 'lens.db');
const shot = join(tmpdir(), 'shieldarc-realitylens.png');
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

const SHOP = 'http://shop.localhost:4000/';
const lens = (page) => page.evaluate(() => {
  const r = document.querySelector('shieldarc-lens')?.shadowRoot;
  if (!r) return null;
  const cards = [...r.querySelectorAll('.card')].map((c) => ({ label: c.querySelector('.lab').textContent, explain: c.querySelector('p').textContent }));
  const hl = CSS.highlights?.get('sa-lens');
  const ranges = hl ? [...hl] : [];
  return {
    state: r.getElementById('state').textContent, cards, marks: document.querySelector('shieldarc-lens-marks')?.shadowRoot.childElementCount ?? 0,
    phrases: ranges.map((x) => x.toString()), inNotes: ranges.some((x) => x.startContainer.parentElement?.closest('.notes')),
    text: r.textContent,
  };
});
const done = (page, ms) => until(async () => { const l = await lens(page); return l && !/Checking/.test(l.state) ? l : null; }, ms, 200);

await startBackend();
log('backend up');
const ctx = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), 'sa-lens-')), {
  executablePath: EXE, headless: true, viewport: { width: 1300, height: 900 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`,
    '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE *.localhost, EXCLUDE 127.0.0.1'],
});
try {
  let [sw] = ctx.serviceWorkers();
  sw ??= await ctx.waitForEvent('serviceworker', { timeout: 15000 });
  token = (await api('POST', '/api/auth/pin', { pin: PIN })).data?.token ?? '';
  const policy = (await api('GET', '/api/policy')).data;
  const reg = () => sw.evaluate(async () => (await chrome.scripting.getRegisteredContentScripts({ ids: ['realitylens'] }))[0] ?? null);
  check('Kid preset: Reality Lens off, script not registered', policy.guards.realityLens === false && (await until(async () => (await reg()) === null, 3000)) === true);
  await api('PATCH', '/api/policy', { guards: { ...policy.guards, realityLens: true } });
  check('guard on: script registered at runtime for the shop', (await until(reg, 8000))?.matches?.includes('*://shop.localhost/*'));

  const page = await ctx.newPage();
  const t0 = Date.now();
  await page.goto(SHOP);
  check('"Checking…" state shows while the Local LLM reads the page', /Checking/.test((await until(() => lens(page), 5000))?.state ?? ''));
  const l = await done(page, 40000);
  log(JSON.stringify(l?.cards));
  check('dark patterns found, with measured Local LLM ms', /^\d+ found · \d+ ms Local LLM$/.test(l?.state ?? ''), `${l?.state} (${Date.now() - t0} ms after load, model may be cold)`);
  const kinds = new Set((l?.cards ?? []).map((c) => c.label.replace('REALITY LENS · ', '')));
  check('at least 3 of the 5 planted patterns are called out', kinds.size >= 3, [...kinds].join(', '));
  check('every callout is anchored on the page: one marker and one highlight per card (D17)', l && l.cards.length === l.marks && l.cards.length === l.phrases.length && l.phrases.every((p) => p.trim().length >= 3), JSON.stringify(l?.phrases));
  check('nothing is flagged in the clean study notes', l && !l.inNotes);
  check('wording: "Local LLM", no VLM/SLM/0 bytes', l && !/VLM|SLM|0 B\b|Bytes/.test(l.text));
  await page.waitForTimeout(2500); // the shop clock ticks; anchors must survive it
  const later = await lens(page);
  check('anchors survive the ticking clock (no empty highlight, every marker visible)', later.phrases.every((p) => p.trim()) && await page.evaluate(() => [...document.querySelector('shieldarc-lens-marks').shadowRoot.children].every((m) => m.style.display !== 'none')), JSON.stringify(later.phrases));
  const domSame = await page.evaluate(() => document.querySelectorAll('mark, [data-sa-lens]').length === 0);
  check('the page DOM is not changed (CSS highlights + overlay)', domSame);
  await page.screenshot({ path: shot });
  const a = await until(async () => ((await api('GET', '/api/alerts')).data ?? []).find((x) => x.source === 'realitylens'), 8000);
  check('medium "realitylens" alert names kinds only, no page text', a?.severity === 'medium' && /^shop\.localhost · /.test(a?.detail ?? '') && !/799|Only 2|saving money|04:00/.test(JSON.stringify(a)), a ? `${a.title} | ${a.detail}` : 'none');

  // A synthetic click can't trigger a new check (only the child's real click)
  // Backend down: the chip says so, nothing is invented
  await stopBackend();
  await ctx.route(`${SHOP}**`, (r) => r.fulfill({ contentType: 'text/html', body: readFileSync(join(ROOT, 'apps/sandbox/shop/index.html')) }));
  await page.reload();
  const off = await done(page, 15000);
  check('backend down: "Local AI Engine Offline", no callouts', /Local AI Engine Offline/.test(off?.state ?? '') && off.cards.length === 0, off?.state);
  await ctx.unroute(`${SHOP}**`);
  await startBackend();
  token = (await api('POST', '/api/auth/pin', { pin: PIN })).data?.token ?? '';
  await page.reload();
  const back = await done(page, 30000);
  check('backend back: a reload checks again', /found|No Dark Patterns/.test(back?.state ?? ''), back?.state);

  await api('PATCH', '/api/policy', { guards: { ...policy.guards, realityLens: false } });
  check('guard off: script unregistered', (await until(async () => (await reg()) === null, 5000)) === true);
} catch (e) {
  check('smoke ran to the end', false, e.stack ?? String(e));
} finally {
  await ctx.close();
  backend.kill();
}
const failedN = results.filter((r) => r[0] === 'FAIL').length;
console.log(`\n${results.length - failedN}/${results.length} passed · screenshot: ${shot}`);
process.exit(failedN ? 1 : 0);
