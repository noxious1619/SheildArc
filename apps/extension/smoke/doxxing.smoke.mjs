// Task 6.6 smoke: pre-send anti-doxxing, in real Chromium, against the REAL backend and sandbox.
// Usage: npm run build -w apps/extension && npm run smoke:doxxing -w apps/extension
// Starts the backend itself (throwaway database, generated test PIN). Port 4000 must be free.
// All non-local hosts are unresolvable for the browser (the "Airplane Mode" part of the check).
// SHIELDARC_ROOT may point at another checkout that has Lane B's backend (default: this repo).
import exifr from 'exifr';
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import { randomInt } from 'node:crypto';
import { readFileSync, existsSync, mkdtempSync, readdirSync } from 'node:fs';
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
const DB = join(mkdtempSync(join(tmpdir(), 'sa-dox-db-')), 'dox.db');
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

const COMPOSE = 'http://social-feed.localhost:4000/compose/';
const shot = join(tmpdir(), 'shieldarc-doxxing.png');
const alerts = async () => (await api('GET', '/api/alerts')).data ?? [];
const modalText = (page) => page.evaluate(() => { const r = document.querySelector('shieldarc-doxxing')?.shadowRoot; return r ? [...r.querySelectorAll('.m')].map((n) => n.textContent).join(' ').replace(/\s+/g, ' ') : null; });
const inModal = (page) => page.locator('shieldarc-doxxing');
const posted = (page) => page.evaluate(() => window.lastPost ?? null);
const gpsOf = async (dataUrl) => exifr.gps(Buffer.from(dataUrl.split(',')[1], 'base64')).catch(() => undefined);
const pick = async (page, label, name) => { await page.click(`text=${label}`); await page.waitForFunction((n) => document.getElementById('fileMeta').textContent.startsWith(n), name); };
const CAPTION = 'Home alone till Sunday, parents in Jaipur! Chilling at Sector 5 park near my house';

await startBackend();
log('backend up');
const ctx = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), 'sa-dox-')), {
  executablePath: EXE, headless: true, viewport: { width: 1400, height: 1000 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`,
    '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE *.localhost, EXCLUDE 127.0.0.1'],
});
try {
  let [sw] = ctx.serviceWorkers();
  sw ??= await ctx.waitForEvent('serviceworker', { timeout: 15000 });
  token = (await api('POST', '/api/auth/pin', { pin: PIN })).data?.token ?? '';
  const policy = (await api('GET', '/api/policy')).data;
  const reg = () => sw.evaluate(async () => (await chrome.scripting.getRegisteredContentScripts({ ids: ['doxxing'] }))[0] ?? null);
  check('anti-doxxing script registered at runtime', (await until(reg, 10000))?.matches?.includes('*://social-feed.localhost/compose*'));
  const ocrIn = (dataUrl) => sw.evaluate((src) => chrome.runtime.sendMessage({ type: 'sa:ocr', src }), dataUrl);

  const page = await ctx.newPage();
  await page.goto(COMPOSE);
  const orig = 'data:image/jpeg;base64,' + readFileSync(join(ROOT, 'apps/sandbox/social-feed/compose/badge-park.jpg')).toString('base64');
  check('test photo really has GPS EXIF', !!(await gpsOf(orig)));

  // ID card at the park + the design's caption → modal
  await pick(page, 'ID card at the park', 'badge-park.jpg');
  const t0 = Date.now();
  await page.click('#postBtn');
  await inModal(page).locator('#go').waitFor({ timeout: 60000 });
  const txt = await modalText(page);
  check('Post is paused: modal "personal details spotted before posting"', /POST PAUSED BEFORE UPLOAD/.test(txt) && /personal details spotted before posting/.test(txt), `${Date.now() - t0} ms after Post (incl. first OCR worker start)`);
  check('photo card: file name, 2 visual leaks (ID region + GPS), OCR-measured label', /badge-park\.jpg/.test(txt) && /2 Visual Leaks/.test(txt) && /School ID Badge · \d+% OCR/.test(txt) && /GPS location in the photo/.test(txt), (txt.match(/School ID Badge · \d+% OCR/) ?? [''])[0]);
  const marks = await page.evaluate(() => [...document.querySelector('shieldarc-doxxing').shadowRoot.querySelectorAll('mark')].map((m) => m.textContent));
  check('caption card: the Local LLM highlights the risky phrases in the draft', marks.length >= 1, JSON.stringify(marks));
  const rw = await page.evaluate(() => document.querySelector('shieldarc-doxxing').shadowRoot.getElementById('rw').textContent);
  check('a safe rewrite is offered without the details', !!rw && !/Jaipur|Sector 5/i.test(rw), rw);
  check('status bar: measured ms, "Zero content uploaded", no banned wording', /\d+ ms On-Device OCR/.test(txt) && /Zero content uploaded/.test(txt) && !/VLM|SLM|0 Bytes|0 B /.test(txt), (txt.match(/\d+ ms On-Device OCR[^Z]*/) ?? [''])[0]);
  check('nothing posted while the modal is open', (await posted(page)) === null);
  await page.screenshot({ path: shot });

  await inModal(page).locator('#go').click();
  const post = await until(() => posted(page), 15000);
  check('Sanitize & Post Safely posts', !!post?.dataUrl, post ? `${post.name} · ${Math.round(post.size / 1024)} KB` : 'nothing');
  check('the posted photo has no GPS (EXIF dropped by the redraw)', (await gpsOf(post.dataUrl)) === undefined);
  const re = await ocrIn(post.dataUrl);
  check('the ID card text can no longer be read back (OCR on the posted photo)', !/2317|Aarav|Sharma/.test(re?.text ?? '') && typeof re?.text === 'string', JSON.stringify((re?.text ?? '').slice(0, 80)));
  check('the posted caption is the safe rewrite', post.caption === rw);
  const a = await until(async () => (await alerts()).find((x) => x.source === 'doxxing'), 10000);
  check('high "doxxing" alert names kinds only', a?.severity === 'high' && a?.title === 'Location and ID removed before posting' && !/2317|Aarav|Jaipur|Sector|12\.97/.test(JSON.stringify(a)), a ? `${a.title} | ${a.detail}` : 'none');

  // Keep Editing and Cancel Post
  await page.goto(COMPOSE);
  await pick(page, 'Selfie with school badge', 'selfie-park.jpg');
  await page.click('#postBtn');
  await inModal(page).locator('#go').waitFor({ timeout: 30000 });
  await inModal(page).locator('#edit').click();
  check('Keep Editing: nothing posted, photo and caption kept', (await posted(page)) === null && (await page.inputValue('#caption')) === CAPTION && (await page.evaluate(() => document.getElementById('photo').files.length)) === 1);
  await page.click('#postBtn');
  await inModal(page).locator('#cancel').waitFor({ timeout: 30000 });
  await inModal(page).locator('#cancel').click();
  check('Cancel Post: nothing posted, photo and caption cleared', (await posted(page)) === null && (await page.inputValue('#caption')) === '' && (await page.evaluate(() => document.getElementById('photo').files.length)) === 0);

  // Auto-blur off: GPS still removed, the card stays readable (the parent's alert says only GPS)
  await page.goto(COMPOSE);
  await pick(page, 'ID card at the park', 'badge-park.jpg');
  await page.fill('#caption', 'Sunny day at the park!');
  await page.click('#postBtn');
  await inModal(page).locator('#bt').waitFor({ timeout: 30000 });
  await inModal(page).locator('#bt').click();
  await inModal(page).locator('#go').click();
  const p2 = await until(() => posted(page), 15000);
  const re2 = await ocrIn(p2.dataUrl);
  check('auto-blur off: GPS still removed, the card is left as is', (await gpsOf(p2.dataUrl)) === undefined && /2317/.test(re2?.text ?? ''));

  // A clean photo and caption post untouched, with no modal
  await page.goto(COMPOSE);
  await pick(page, 'Mountains (clean)', 'safe-mountains.jpg');
  await page.fill('#caption', 'Sunny day at the hills!');
  await page.click('#postBtn');
  const p3 = await until(() => posted(page), 30000);
  const origSize = readFileSync(join(ROOT, 'apps/sandbox/social-feed/img/safe-mountains.jpg')).length;
  check('clean photo + caption: posted untouched, no modal', !!p3 && p3.size === origSize && !(await page.$('shieldarc-doxxing')), `${p3?.size} vs ${origSize} bytes`);

  // A site without a compose form (live-site path, served by the test): the picked photo is held and checked
  await ctx.route('https://x.com/**', (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html><input id="f" type="file"><p id="got">none</p><p id="seen">none</p><script>f.addEventListener("input",()=>{seen.textContent="input:"+f.files.length});setInterval(()=>{if(f.files.length&&seen.textContent==="none")seen.textContent="polled:"+f.files[0].name},20);f.addEventListener("change",()=>{got.textContent=f.files[0]?f.files[0].name+" "+f.files[0].size:"none"})</script>' }));
  // It may be past the Kid preset's bedtime (21:00), which blocks every non-local site: switch it off for this check.
  await api('PATCH', '/api/policy', { bedtime: { ...policy.bedtime, enabled: false } });
  await sleep(1500);
  const x = await ctx.newPage();
  await x.goto('https://x.com/compose/post');
  const MOUNT = join(ROOT, 'apps/sandbox/social-feed/img/safe-mountains.jpg');
  await x.setInputFiles('#f', join(ROOT, 'apps/sandbox/social-feed/compose/selfie-park.jpg'));
  await inModal(x).locator('#go').waitFor({ timeout: 30000 });
  await x.setInputFiles('#f', MOUNT); // a second pick while the first is held
  await sleep(300);
  check('a second pick during the check is held too (input emptied, no events)', (await x.textContent('#seen')) === 'none' && (await x.evaluate(() => f.files.length)) === 0);
  await inModal(x).locator('#cancel').click();
  const g1 = await until(async () => { const t = await x.textContent('#got'); return t !== 'none' && t; }, 15000);
  check('…the newest pick (clean) is checked next and handed over untouched', g1 === `safe-mountains.jpg ${readFileSync(MOUNT).length}`, g1 || '');
  await x.evaluate(() => { got.textContent = 'none'; seen.textContent = 'none'; f.value = ''; });
  await x.setInputFiles('#f', join(ROOT, 'apps/sandbox/social-feed/compose/selfie-park.jpg'));
  await inModal(x).locator('#go').waitFor({ timeout: 30000 });
  check('no-form site: the site does not see the photo until it is checked (change, input or polling files)', (await x.textContent('#got')) === 'none' && (await x.textContent('#seen')) === 'none');
  await inModal(x).locator('#go').click();
  const got = await until(async () => { const t = await x.textContent('#got'); return t !== 'none' && t; }, 10000);
  check('…Sanitize & Use Photo hands the site the cleaned photo', /^selfie-park\.jpg \d+$/.test(got || '') && Number(got.split(' ')[1]) !== readFileSync(join(ROOT, 'apps/sandbox/social-feed/compose/selfie-park.jpg')).length, got || '');
  await x.close();

  // Backend down: photo checks still run on this laptop; the caption falls back to masking
  await stopBackend();
  const html = readFileSync(join(ROOT, 'apps/sandbox/social-feed/compose/index.html'), 'utf8');
  await ctx.route(`${COMPOSE}**`, (r) => r.request().url().endsWith('/compose/') ? r.fulfill({ contentType: 'text/html', body: html }) : r.fulfill({ contentType: 'image/jpeg', body: readFileSync(join(ROOT, 'apps/sandbox/social-feed/compose', r.request().url().split('/').pop())) }));
  await page.goto(COMPOSE);
  await pick(page, 'ID card at the park', 'badge-park.jpg');
  await page.fill('#caption', 'Call me on 98765 43210 after school');
  await page.click('#postBtn');
  await inModal(page).locator('#go').waitFor({ timeout: 30000 });
  const off = await modalText(page);
  check('backend down: photo still checked, caption masked, "Local AI Engine Offline"', /2 Visual Leaks/.test(off) && /LOCAL AI ENGINE OFFLINE/.test(off) && /\[phone removed\]/.test(off));
  await inModal(page).locator('#go').click();
  const p4 = await until(() => posted(page), 15000);
  check('…and posts with the phone masked and GPS removed', p4?.caption === 'Call me on [phone removed] after school' && (await gpsOf(p4.dataUrl)) === undefined);
  await ctx.unroute(`${COMPOSE}**`);
  await startBackend();
  token = (await api('POST', '/api/auth/pin', { pin: PIN })).data?.token ?? '';

  await api('PATCH', '/api/policy', { guards: { ...policy.guards, antiDoxxing: false } });
  check('antiDoxxing off: script unregistered', (await until(async () => (await reg()) === null, 5000)) === true);
  await api('PATCH', '/api/policy', { guards: { ...policy.guards, antiDoxxing: true } });
  check('antiDoxxing on again: re-registered', !!(await until(reg, 5000)));
} catch (e) {
  check('smoke ran to the end', false, e.stack ?? String(e));
} finally {
  await ctx.close();
  backend.kill();
}
const failedN = results.filter((r) => r[0] === 'FAIL').length;
console.log(`\n${results.length - failedN}/${results.length} passed · screenshot: ${shot}`);
process.exit(failedN ? 1 : 0);
