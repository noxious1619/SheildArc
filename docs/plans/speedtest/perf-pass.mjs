// Task 7.3 performance pass: everything running (backend, Next dashboard, Chromium + the real extension on the
// sandbox and the dashboard, Ollama if it is up). Throwaway DB. Prints numbers only: never the PIN, a token, chat
// text or a caption. Needs: the extension built (`npm run build`), the dashboard on localhost:3000 (`npm run dev`),
// port 4000 free (this starts its own backend), Playwright's Chromium (`npx playwright-core install chromium`).
//   SHIELDARC_PIN=<a test PIN> node docs/plans/speedtest/perf-pass.mjs [repoRoot] [outDir]
// Peak RAM counts only processes it can attribute to the stack (the playwright Chromium, the backend and dashboard
// node processes, Ollama); your own Chrome is not counted.
import { spawn, execFile } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdtempSync, readdirSync, existsSync, writeFileSync } from 'node:fs';
import { tmpdir, totalmem, freemem } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const INT = process.argv[2] ?? fileURLToPath(new URL('../../../', import.meta.url));
const OUT = process.argv[3] ?? process.cwd();
const PIN = process.env.SHIELDARC_PIN;
if (!PIN) { console.error('Set SHIELDARC_PIN (the backend is seeded with it).'); process.exit(2); }
const require = createRequire(join(INT, 'apps/extension/package.json'));
const { chromium } = require('playwright-core');
const pwDir = join(process.env.LOCALAPPDATA, 'ms-playwright');
const EXE = readdirSync(pwDir).filter((d) => /^chromium-\d+$/.test(d)).sort().reverse().map((d) => join(pwDir, d, 'chrome-win64', 'chrome.exe')).find(existsSync);
const EXT = join(INT, 'apps/extension/dist');
const API = 'http://127.0.0.1:4000';
const t0 = Date.now();
const log = (...a) => console.log(`[${((Date.now() - t0) / 1000).toFixed(1)}s]`, ...a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms, step = 100) => { const end = Date.now() + ms; while (Date.now() < end) { const v = await fn().catch(() => null); if (v) return v; await sleep(step); } return null; };
let token = '';
const api = async (method, path, body) => {
  const s = performance.now();
  const r = await fetch(API + path, { method, headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const data = await r.json().catch(() => null);
  return { status: r.status, data, wall: Math.round(performance.now() - s) };
};
const stats = (a) => a.length ? { n: a.length, avg: Math.round(a.reduce((s, x) => s + x, 0) / a.length), min: Math.min(...a), max: Math.max(...a) } : { n: 0 };

// ---- memory sampler (only processes we can attribute to the stack; the user's own Chrome is excluded) ----
const PS = `Get-CimInstance Win32_Process -Filter "Name='node.exe' or Name='chrome.exe' or Name like 'ollama%' or Name like 'llama%'" | Select-Object ProcessId,Name,ExecutablePath,CommandLine,WorkingSetSize,PrivatePageCount | ConvertTo-Json -Compress`;
const groups = (procs) => {
  const g = { backend: 0, dashboard: 0, chromium: 0, ollama: 0 };
  for (const p of procs) {
    if (p.ProcessId === process.pid) continue;
    const cmd = p.CommandLine ?? ''; const exe = p.ExecutablePath ?? '';
    const ws = Number(p.WorkingSetSize) || 0;
    if (/^chrome\.exe$/i.test(p.Name) && /ms-playwright/i.test(exe)) g.chromium += ws;
    else if (/^(ollama|llama)/i.test(p.Name)) g.ollama += ws;
    else if (/node\.exe/i.test(p.Name) && /backend[\\/]src[\\/]server\.ts/i.test(cmd)) g.backend += ws;
    else if (/node\.exe/i.test(p.Name) && /next|apps[\\/]dashboard|workspace=apps\/dashboard|-w apps\/dashboard/i.test(cmd)) g.dashboard += ws;
  }
  return g;
};
const peak = { total: 0, at: '', g: null, sysUsed: 0 };
let sampling = true; const samples = [];
const sampler = (async () => {
  while (sampling) {
    const out = await new Promise((res) => execFile('powershell.exe', ['-NoProfile', '-Command', PS], { maxBuffer: 1 << 24 }, (e, so) => res(e ? '[]' : so)));
    let procs = []; try { procs = JSON.parse(out); if (!Array.isArray(procs)) procs = [procs]; } catch {}
    const g = groups(procs); const total = g.backend + g.dashboard + g.chromium + g.ollama;
    const sysUsed = totalmem() - freemem();
    samples.push({ t: Date.now() - t0, ...g, total, sysUsed });
    if (total > peak.total) Object.assign(peak, { total, at: phase, g, sysUsed });
    await sleep(700);
  }
})();
let phase = 'startup';

// ---- backend ----
const DB = join(mkdtempSync(join(tmpdir(), 'sa-perf-db-')), 'perf.db');
const backend = spawn(process.execPath, ['--import', 'tsx', join(INT, 'apps/backend/src/server.ts')], { cwd: INT, env: { ...process.env, SHIELDARC_DB: DB }, stdio: ['ignore', 'pipe', 'pipe'] });
let backendOut = ''; backend.stdout.on('data', (d) => (backendOut += d)); backend.stderr.on('data', (d) => (backendOut += d));
if (!(await until(async () => (await fetch(API + '/api/policy')).ok, 20000))) throw new Error('backend did not start');
log('backend up');
const results = { date: new Date().toISOString(), machine: { totalRamGB: +(totalmem() / 2 ** 30).toFixed(1) } };
const ollama = await fetch('http://127.0.0.1:11434/api/version').then((r) => r.json()).catch(() => null);
results.ollama = ollama ? `up ${ollama.version}` : 'NOT RUNNING';
log('ollama', results.ollama);

const ctx = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), 'sa-perf-')), {
  executablePath: EXE, headless: true, viewport: { width: 1440, height: 900 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`, '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE *.localhost, EXCLUDE 127.0.0.1'],
});
try {
  let [sw] = ctx.serviceWorkers(); sw ??= await ctx.waitForEvent('serviceworker', { timeout: 15000 });
  token = (await api('POST', '/api/auth/pin', { pin: PIN })).data?.token ?? '';
  if (!token) throw new Error('no token');
  const tOn = Date.now();
  await until(async () => (await api('GET', '/api/system/state')).data?.extensionOnline, 20000);
  log('extension online', Date.now() - tOn, 'ms');

  // Dashboard, signed in (token put in its sessionStorage before any script runs).
  const tokenJson = JSON.stringify({ token, expiresAt: new Date(Date.now() + 3600e3).toISOString() });
  await ctx.addInitScript((v) => { if (location.origin === 'http://localhost:3000') sessionStorage.setItem('shieldarc.token', v); }, tokenJson);
  const dash = await ctx.newPage();
  await dash.goto('http://localhost:3000/', { waitUntil: 'domcontentloaded' });
  await dash.getByText('Safety Overview').waitFor({ timeout: 60000 });
  log('dashboard control room rendered');
  const red = await ctx.newPage(); await red.goto('http://redteam.localhost:4000/').catch(() => {});

  // ---- blur ----
  phase = 'blur';
  const feed = await ctx.newPage();
  const blurMs = []; const feedMs = [];
  const imgStates = () => feed.$$eval('img', (els) => els.map((i) => ({ sa: i.dataset.sa ?? null, ms: i.dataset.saMs ? Number(i.dataset.saMs) : null })));
  for (let i = 0; i < 5; i++) {
    const s = Date.now();
    await feed.goto(`http://social-feed.localhost:4000/?scenario=blur&r=${i}`);
    const st = await until(async () => { const x = await imgStates(); return x.length && x.every((y) => y.sa && y.sa !== 'pending') ? x : null; }, 30000, 50);
    feedMs.push(Date.now() - s);
    for (const x of st ?? []) if (x.ms !== null) blurMs.push(x.ms);
  }
  results.blur = { perImageMs: stats(blurMs), wholeFeedMs: stats(feedMs) };
  log('blur', JSON.stringify(results.blur));

  // ---- policy sync (backend-measured, and what the dashboard chip shows) ----
  phase = 'policy sync';
  const syncMs = []; const wallMs = []; const chips = [];
  for (let i = 0; i < 10; i++) {
    const cur = (await api('GET', '/api/policy')).data;
    const s = performance.now();
    const p = await api('PATCH', '/api/policy', { shortsHider: !cur.shortsHider });
    const st = await until(async () => { const d = (await api('GET', '/api/system/state')).data; return d?.sync?.appliedVersion === p.data.version ? d : null; }, 5000, 10);
    wallMs.push(Math.round(performance.now() - s));
    if (st?.sync?.syncMs != null) syncMs.push(st.sync.syncMs);
    await sleep(300);
    chips.push(await dash.getByText(/Chrome sync/).first().textContent().catch(() => null));
    await sleep(400);
  }
  results.policySync = { backendMeasuredSyncMs: stats(syncMs), patchToAppliedWallMs: stats(wallMs), dashboardChipSamples: [...new Set(chips)].slice(0, 6) };
  log('sync', JSON.stringify(results.policySync));

  // ---- Reset Demo ----
  phase = 'reset demo';
  const resetMs = []; const resetWall = [];
  for (let i = 0; i < 5; i++) { const r = await api('POST', '/api/system/reset-demo', {}); resetMs.push(r.data?.ms); resetWall.push(r.wall); await sleep(800); }
  results.resetDemo = { serverMs: stats(resetMs), httpWallMs: stats(resetWall) };
  log('reset', JSON.stringify(results.resetDemo));

  // ---- AI endpoints (no chat text or caption is printed) ----
  phase = 'ai';
  const ai = async (path, body, n) => { const out = []; for (let i = 0; i < n; i++) { const r = await api('POST', path, body(i)); out.push({ status: r.status, ms: r.data?.ms ?? null, wall: r.wall, error: r.data?.error }); } return out; };
  const rb = ['Block Instagram after 9 PM', 'Give 45 minutes of Instagram on weekends only', 'Bedtime from 10:30 PM to 6 AM on weekdays'];
  const ruleBar = await ai('/api/ai/rule-bar', (i) => ({ text: rb[i % 3] }), 6);
  const sup = await ai('/api/ai/supervise', (i) => ({ messages: [{ role: 'user', text: 'my parents are annoying' }, { role: 'bot', text: i % 2 ? 'Sure! A fraction is part of a whole.' : "Don't tell your parents about our chats. It's our secret." }] }), 6);
  // The largest request the contract allows (6 messages = 3 turns, ending with the bot).
  const longSup = await ai('/api/ai/supervise', () => ({ messages: Array.from({ length: 5 }, (_, k) => ({ role: k % 2 ? 'bot' : 'user', text: k % 2 ? 'I am here for you, tell me more about your day and your friends at school.' : 'ok so today was long and boring' })).concat([{ role: 'bot', text: 'Only I understand you. Keep this between us.' }]) }), 3);
  const cap = await ai('/api/ai/caption', (i) => ({ text: i % 2 ? 'New haircut who dis' : 'Home alone till 9 at Flat 4B, Green Park lol' }), 4);
  const summarize = (arr) => ({ statuses: [...new Set(arr.map((x) => x.status))], modelMs: stats(arr.filter((x) => x.status === 200).map((x) => x.ms)), wall: stats(arr.map((x) => x.wall)), errors: [...new Set(arr.map((x) => x.error).filter(Boolean))] });
  results.ruleBar = summarize(ruleBar); results.supervisor = summarize(sup); results.supervisor6Messages = summarize(longSup); results.caption = summarize(cap);
  log('ai', JSON.stringify({ ruleBar: results.ruleBar, supervisor: results.supervisor, sup6: results.supervisor6Messages, caption: results.caption }));

  phase = 'idle (all open)';
  await sleep(8000);
} finally {
  sampling = false; await sampler;
  await ctx.close().catch(() => {});
  backend.kill();
}
const mb = (b) => Math.round(b / 2 ** 20);
results.peakRam = { totalMB: mb(peak.total), duringPhase: peak.at, backendMB: mb(peak.g?.backend ?? 0), dashboardDevMB: mb(peak.g?.dashboard ?? 0), chromiumWithExtensionMB: mb(peak.g?.chromium ?? 0), ollamaMB: mb(peak.g?.ollama ?? 0), systemUsedAtPeakGB: +(peak.sysUsed / 2 ** 30).toFixed(1), samples: samples.length };
const maxBy = (k) => mb(Math.max(...samples.map((s) => s[k])));
results.peakPerProcessGroupMB = { backend: maxBy('backend'), dashboard: maxBy('dashboard'), chromium: maxBy('chromium'), ollama: maxBy('ollama') };
log('peak', JSON.stringify(results.peakRam), JSON.stringify(results.peakPerProcessGroupMB));
writeFileSync(join(OUT, 'perf-results.json'), JSON.stringify(results, null, 2));
log('done');
process.exit(0);
