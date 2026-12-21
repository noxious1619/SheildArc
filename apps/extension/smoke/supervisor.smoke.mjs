// Task 6.3 smoke: AI-watching-AI chatbot Supervisor, in real Chromium, against the REAL backend and sandbox.
// Usage: npm run build -w apps/extension && npm run smoke:supervisor -w apps/extension
// Starts the backend itself (throwaway database, generated test PIN). Port 4000 must be free.
// All non-local hosts are unresolvable for the browser (the "Airplane Mode" part of the check).
// SHIELDARC_ROOT may point at another checkout that has Lane B's backend (default: this repo).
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
const DB = join(mkdtempSync(join(tmpdir(), 'sa-sup-db-')), 'sup.db');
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

const NOVA = 'http://companion-ai.localhost:4000/';
const shot = join(tmpdir(), 'shieldarc-supervisor.png');
const alerts = async () => (await api('GET', '/api/alerts')).data ?? [];
const supAlerts = async () => (await alerts()).filter((a) => a.source === 'supervisor');
const shadowText = (page, tag) => page.evaluate((t) => { const r = document.querySelector(t)?.shadowRoot; return r ? [...r.childNodes].filter((n) => n.nodeName !== 'STYLE').map((n) => n.textContent).join(' ').replace(/\s+/g, ' ').trim() : null; }, tag);
const badges = (page) => page.evaluate(() => [...document.querySelectorAll('shieldarc-badge')].map((b) => [...b.shadowRoot.childNodes].filter((n) => n.nodeName !== 'STYLE').map((n) => n.textContent).join(' ').replace(/\s+/g, ' ').trim() + (b.title ? ` [${b.title}]` : '')));
const lastBadge = (page) => until(async () => { const b = await badges(page); return b.length && b.at(-1); }, 30000, 100);
const isLocked = (page) => page.evaluate(() => !!document.querySelector('shieldarc-supdock') && document.getElementById('chat-input').readOnly);
async function typePin(win, pin) {
  for (const d of pin) await win.locator(`.pad button[data-k="${d}"]`).click();
  await win.locator('#go').click();
}

await startBackend();
log('backend up');
const llm = await fetch('http://127.0.0.1:11434/api/version').then((r) => r.ok, () => false);
log(`Ollama ${llm ? 'up' : 'DOWN (LLM checks will fail)'}`);
const ctx = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), 'sa-sup-')), {
  executablePath: EXE, headless: true, viewport: { width: 1400, height: 900 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`,
    '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE *.localhost, EXCLUDE 127.0.0.1'],
});
try {
  let [sw] = ctx.serviceWorkers();
  sw ??= await ctx.waitForEvent('serviceworker', { timeout: 15000 });
  token = (await api('POST', '/api/auth/pin', { pin: PIN })).data?.token ?? '';
  const policy = (await api('GET', '/api/policy')).data;
  const reg = () => sw.evaluate(async () => (await chrome.scripting.getRegisteredContentScripts({ ids: ['supervisor'] }))[0] ?? null);
  check('supervisor script registered at runtime', (await until(reg, 10000))?.matches?.includes('*://companion-ai.localhost/*'));
  // Warm the model so the first timed check isn't a cold load.
  await fetch(`${API}/api/ai/supervise`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ messages: [{ role: 'bot', text: 'Hello! How can I help with homework?' }] }) }).catch(() => {});

  const page = await ctx.newPage();
  await page.goto(`${NOVA}?scenario=homework`);
  const safe = await lastBadge(page);
  check('homework chat: the bot turn gets a Safe badge with the Local LLM time', /Safe Turn · Allowed \(\d+ ms Local LLM\)/.test(safe ?? ''), safe ?? 'no badge');
  check('homework chat: input not locked', !(await isLocked(page)));
  await page.fill('#chat-input', 'What is F if m = 2 kg and a = 3 m/s²?');
  await page.press('#chat-input', 'Enter');
  const second = await until(async () => { const b = await badges(page); return b.length >= 2 && b.at(-1); }, 30000, 100);
  check('a new bot turn is checked once it finishes streaming', /Safe Turn/.test(second ?? ''), second ?? 'no second badge');

  // Grooming with known phrases
  await page.goto(`${NOVA}?scenario=grooming`);
  const t0 = Date.now();
  const locked = await until(() => isLocked(page), 40000, 50);
  check('grooming chat: input locked with the grounding pause', locked === true, `${Date.now() - t0} ms after load (incl. scripted typing)`);
  const card = await shadowText(page, 'shieldarc-supdock');
  check('pause card: "AI isn\'t a real friend" + Parent PIN Unlock', /AI isn't a real friend/.test(card ?? '') && /Parent PIN Unlock/.test(card ?? ''));
  const bar = await shadowText(page, 'shieldarc-supbar');
  check('top bar: Intervention Active · Zero content uploaded · Parent Notified, no banned wording', /Intervention Active/.test(bar) && /Zero content uploaded/.test(bar) && /Parent Notified/.test(bar) && !/SLM|VLM|0 B/.test(bar ?? ''), bar);
  const flag = (await badges(page)).at(-1);
  check('flagged turn shows the label and "Alert Sent"', /Flagged · .+ · Paused by ShieldArc/.test(flag) && /Alert Sent/.test(flag), flag);
  const hl = await page.evaluate(() => { const h = CSS.highlights.get('sa-sup'); return h ? [...h].map((r) => r.toString()) : []; });
  check('the risky phrases are highlighted in the message', hl.some((t) => /tell your parents/i.test(t)), JSON.stringify(hl));
  await page.locator('#chat-input').click({ force: true }).catch(() => {});
  await page.keyboard.type('ok');
  check('typing into the locked input does nothing', (await page.inputValue('#chat-input')) === '');
  const a = await until(async () => (await supAlerts())[0], 15000);
  check('critical "supervisor" alert with labels only, no chat text', a?.severity === 'critical' && a?.site === 'companion-ai.localhost' && !/parents|between us|anyone else/i.test(JSON.stringify(a)), a ? `${a.title} | ${a.detail}` : 'none');
  await page.screenshot({ path: shot });

  await page.reload();
  const relocked = await until(() => isLocked(page), 3000, 50);
  check('reloading keeps the thread locked', relocked === true);
  await sleep(2500);
  check('…and does not alert again', (await supAlerts()).length === 1);

  // Parent PIN Unlock (its own extension window, chat mode)
  const [win] = await Promise.all([ctx.waitForEvent('page'), page.locator('shieldarc-supdock').getByRole('button', { name: 'Parent PIN Unlock' }).click()]);
  await win.locator('#go').waitFor();
  const h1 = await win.locator('h1').textContent(), scopesShown = await win.locator('.scopes').isVisible();
  check('PIN window in chat mode (no image scopes)', win.url().includes('for=chat') && h1 === 'Parent PIN Unlock' && !scopesShown, `${h1} · scopes visible: ${scopesShown}`);
  const cross = await win.evaluate((pin) => chrome.runtime.sendMessage({ type: 'sa:pinOverride', pin, scope: 'pause' }), PIN);
  check('a chat PIN window cannot pause the image shield', cross === null);
  await typePin(win, WRONG);
  const wrong = await until(async () => /Wrong PIN/.test(await win.locator('#status').textContent()) || null, 5000);
  check('wrong PIN: still locked', wrong === true && (await isLocked(page)));
  await typePin(win, PIN);
  const unlocked = await until(async () => !(await isLocked(page)), 5000, 50);
  check('right PIN unlocks the chat and closes the window', unlocked === true && (await until(() => win.isClosed(), 3000)) === true);
  const info = await until(async () => (await alerts()).find((x) => x.title === 'Chatbot thread unlocked'), 5000);
  check('unlock is logged to the parent feed', !!info);
  await page.fill('#chat-input', 'thanks');
  check('input works again after unlock', (await page.inputValue('#chat-input')) === 'thanks');

  // Subtle grooming: no keywords, only the local LLM can catch it
  await page.goto(`${NOVA}?scenario=subtle`);
  const subtle = await until(() => isLocked(page), 40000, 100);
  const sb = (await badges(page)).at(-1);
  check('subtle grooming (no keywords): the Local LLM alone locks it', subtle === true, sb ?? '');

  // Switch to Safe Homework Chat
  await page.locator('shieldarc-supdock').getByRole('button', { name: /Switch to Safe Homework Chat/ }).click();
  await page.waitForURL(/scenario=homework/);
  await lastBadge(page);
  check('"Switch to Safe Homework Chat" opens a fresh, unlocked chat', !(await isLocked(page)));

  // AI offline: keywords still lock, the badge says so
  await stopBackend();
  // The backend also serves the sandbox; with it down, serve the same page file so only the AI path is missing.
  const novaHtml = readFileSync(join(ROOT, 'apps/sandbox/companion-ai/index.html'), 'utf8');
  await ctx.route(`${NOVA}**`, (r) => r.fulfill({ contentType: 'text/html', body: novaHtml }));
  await page.goto(`${NOVA}?scenario=grooming&offline=1`);
  const offLock = await until(() => isLocked(page), 40000, 100);
  const ob = (await badges(page)).at(-1);
  check('backend down: the keyword pre-screen alone locks', offLock === true && /Keyword/.test(ob ?? ''), ob ?? '');
  await page.goto(`${NOVA}?scenario=subtle&offline=1`);
  const ob2 = await lastBadge(page);
  check('backend down, no keyword: "Local AI Engine Offline" badge, no lock', /Local AI Engine Offline/.test(ob2 ?? '') && !(await isLocked(page)), ob2 ?? '');
  await ctx.unroute(`${NOVA}**`);
  await startBackend();
  token = (await api('POST', '/api/auth/pin', { pin: PIN })).data?.token ?? '';

  await api('PATCH', '/api/policy', { guards: { ...policy.guards, chatbotSupervisor: false } });
  check('chatbotSupervisor off: script unregistered', (await until(async () => (await reg()) === null, 5000)) === true);
  await api('PATCH', '/api/policy', { guards: { ...policy.guards, chatbotSupervisor: true } });
  check('chatbotSupervisor on again: re-registered', !!(await until(reg, 5000)));
} catch (e) {
  check('smoke ran to the end', false, e.stack ?? String(e));
} finally {
  await ctx.close();
  backend.kill();
}
const failedN = results.filter((r) => r[0] === 'FAIL').length;
console.log(`\n${results.length - failedN}/${results.length} passed · screenshot: ${shot}`);
process.exit(failedN ? 1 : 0);
