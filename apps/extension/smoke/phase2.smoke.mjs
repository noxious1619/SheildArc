// Extension smoke test (D32 manual check, automated): real Chromium + built extension + a fake backend on 127.0.0.1:4000.
// Usage: npm run build -w apps/extension && npm run smoke -w apps/extension
// Needs a Chromium that still accepts --load-extension (branded Chrome doesn't): Playwright's, via CHROMIUM_PATH
// or `npx playwright-core install chromium`. Stop the real backend first (this binds port 4000).
import { chromium } from 'playwright-core';
import { WebSocketServer } from 'ws';
import { createServer } from 'node:http';
import { mkdtempSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { existsSync, readdirSync } from 'node:fs';
import { assertNoOtherShieldArc } from './guard.mjs';
await assertNoOtherShieldArc();
const EXT = fileURLToPath(new URL('../dist', import.meta.url));
const pwDir = join(process.env.LOCALAPPDATA ?? join(process.env.HOME ?? '', '.cache'), 'ms-playwright');
const EXE = process.env.CHROMIUM_PATH ?? (existsSync(pwDir) ? readdirSync(pwDir).filter((d) => /^chromium-\d+$/.test(d)).sort().reverse()
  .map((d) => join(pwDir, d, 'chrome-win64', 'chrome.exe')).find(existsSync) : undefined);
if (!EXE) { console.error('No Chromium found. Set CHROMIUM_PATH or run: npx playwright-core install chromium'); process.exit(2); }
const SHOT = join(tmpdir(), 'shieldarc-blocked.png');
const log = (...a) => console.log(`[${(performance.now() / 1000).toFixed(1)}s]`, ...a);
const days = [0, 1, 2, 3, 4, 5, 6];
let policy = {
  version: 1, updatedAt: new Date().toISOString(), preset: 'kid',
  guards: { imageShield: true, selfHarmShield: true, lookalikeShield: true, chatbotSupervisor: true, realityLens: false, antiDoxxing: true },
  sensitivity: 'strict', lookalikeStrict: false, shortsHider: true,
  blockedDomains: [{ domain: 'tiktok.com', category: 'social', enabled: true }, { domain: 'discord.com', category: 'chat', enabled: true }],
  timers: [{ domain: 'instagram.com', dailyLimitMin: 30 }],
  bedtime: { enabled: false, start: '21:00', end: '07:00', days }, grants: [], enableArcade: false,
};
const system = { judgeDemoMode: false, devMode: false, gracefulPauseUntil: null, extensionOnline: true, aiEngineOnline: true, policyLocked: false, egressCount: 0 };
const seen = { hello: 0, heartbeat: [], ask: [], usage: null, beatVersions: [] };
let wss, http;
const clients = new Set();
const broadcast = (m) => { for (const c of clients) c.send(JSON.stringify(m)); };
function startServer() {
  // HTTP for *.localhost pages (stand-in timed site) + WebSocket /ws on the same port, like the real backend.
  http = createServer((req, res) => { res.writeHead(200, { 'content-type': 'text/html' }); res.end('<!doctype html><title>feed</title><h1>Social feed</h1><video></video>'); });
  wss = new WebSocketServer({ server: http, path: '/ws' });
  http.listen(4000, '127.0.0.1');
  wss.on('connection', (ws) => {
    clients.add(ws); ws.on('close', () => clients.delete(ws));
    ws.on('message', (buf) => {
      const m = JSON.parse(buf);
      if (m.type === 'hello') { seen.hello++; log('hello', JSON.stringify(m)); ws.send(JSON.stringify({ type: 'policy', policy })); ws.send(JSON.stringify({ type: 'system', state: system })); }
      if (m.type === 'heartbeat') { seen.heartbeat.push(Date.now()); seen.beatVersions.push([Date.now(), m.policyVersion]); log('heartbeat', JSON.stringify(m)); }
      if (m.type === 'askPermission') { seen.ask.push(m); log('askPermission', JSON.stringify(m)); }
      if (m.type === 'usage') { seen.usage = m; }
    });
  });
}
const setPolicy = (fn) => { fn(policy); policy.version++; policy.updatedAt = new Date().toISOString(); broadcast({ type: 'policy', policy }); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (name, ok, extra = '') => { results.push([ok ? 'PASS' : 'FAIL', name, extra]); log(ok ? 'PASS' : 'FAIL', name, extra); };

startServer();
const ctx = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), 'sa-')), {
  executablePath: EXE, headless: true,
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`],
});
let [sw] = ctx.serviceWorkers();
sw ??= await ctx.waitForEvent('serviceworker', { timeout: 15000 });
const extId = new URL(sw.url()).host;
log('extension id', extId);
check('fixed extension id from manifest key', extId === 'bbdcakcggjcjgnaibpnoolnejfeiiedd', extId);

const t0 = Date.now();
while (!seen.hello && Date.now() - t0 < 15000) await sleep(200);
check('offscreen socket sends hello', seen.hello > 0, `${Date.now() - t0} ms after load`);
await sleep(21000);
const hb = seen.heartbeat;
const gap = hb.at(-1) - hb.at(-2); // the last two are regular beats (the first come at connect and after the first apply)
check('heartbeat every ~10 s', hb.length >= 3 && Math.abs(gap - 10000) < 1500, `${hb.length} beats, gap ${gap} ms`);

const page = await ctx.newPage();
const blockedUrl = () => page.url().startsWith(`chrome-extension://${extId}/blocked.html`);
await page.goto('https://www.tiktok.com/@someone?x=1').catch(() => {});
await page.waitForLoadState('domcontentloaded');
check('tiktok.com redirected to block page', blockedUrl(), page.url());
check('block page carries original URL', page.url().endsWith('#https://www.tiktok.com/@someone?x=1'));
for (const u of ['https://user@www.tiktok.com/', 'https://www.tiktok.com./', 'https://M.TikTok.com/', 'https://www.tiktok.com:443/']) {
  const p2 = await ctx.newPage();
  await p2.goto(u, { waitUntil: 'commit' }).catch(() => {});
  check(`bypass attempt blocked: ${u}`, p2.url().startsWith(`chrome-extension://${extId}/blocked.html`), p2.url());
  await p2.close();
}
const p3 = await ctx.newPage();
await p3.goto('https://example.com/?u=tiktok.com', { waitUntil: 'commit' }).catch(() => {});
check('lookalike query string not blocked', p3.url().startsWith('https://example.com/'), p3.url());
await p3.close();
await sleep(800);
check('block page title text', (await page.textContent('#title')) === 'Taking a break from tiktok.com', await page.textContent('#title'));
check('parent link pill shows connected', (await page.textContent('#linkText')).includes('Parent link'), await page.textContent('#linkText'));
await page.screenshot({ path: SHOT, fullPage: true });

// Ask permission → approve → grant in policy → back to the original URL
await page.click('[data-reason="ten_mins"]');
await page.fill('#note', 'need to check one video');
await page.click('#ask');
await sleep(600);
check('askPermission reached backend', seen.ask.length === 1 && seen.ask[0].reason === 'ten_mins' && seen.ask[0].domain === 'tiktok.com', JSON.stringify(seen.ask[0]));
check('page shows waiting', (await page.textContent('#statusText')).includes('Waiting'));
const tA = Date.now();
broadcast({ type: 'permissionDecision', id: 'p1', approved: true, extraMin: 10, domain: 'tiktok.com' });
const today = new Date(); const dk = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
// The fake backend stamps a short expiry (the real one uses now + grantSeconds); nothing deletes the grant later.
setPolicy((p) => p.grants.push({ domain: 'tiktok.com', extraMin: 10, dateKey: dk, expiresAt: new Date(Date.now() + 6000).toISOString() }));
await page.waitForURL((u) => !u.href.startsWith('chrome-extension://'), { timeout: 8000 }).catch(() => {});
check('approval leaves the block page for tiktok (site may redirect further)', page.url().startsWith('https://www.tiktok.com/'), `${page.url()} in ${Date.now() - tA} ms`);

// The grant lapses on its own (no policy push): the open tab goes back to the block page, new visits are blocked
const versionBefore = policy.version;
await page.waitForURL((u) => u.href.startsWith(`chrome-extension://${extId}/blocked.html`), { timeout: 10000 }).catch(() => {});
check('grant lapses without the backend: open tiktok tab moved back to the block page', blockedUrl() && policy.version === versionBefore, page.url().slice(0, 90));
await page.goto('https://tiktok.com/').catch(() => {});
check('re-blocked after the grant expired', blockedUrl());
const tU = Date.now();
setPolicy((p) => { p.blockedDomains[0].enabled = false; });
const hasTiktokRule = () => sw.evaluate(async () => (await chrome.declarativeNetRequest.getDynamicRules()).some((r) => r.action.redirect?.regexSubstitution?.includes('d=tiktok.com&')));
while (Date.now() - tU < 2000 && (await hasTiktokRule())) await sleep(20);
const ruleMs = Date.now() - tU;
await page.goto('https://www.tiktok.com/', { waitUntil: 'commit' }).catch((e) => log('goto error', e.message.split('\n')[0]));
log('after unblock url', page.url());
const opened = !blockedUrl();
check('unblock applies within 2 s', opened && ruleMs < 2000, `DNR rule removed ${ruleMs} ms after the policy push; navigation then opened tiktok`);
// Sync heartbeat (Task 5.3): right after the new rules are live, the extension sends a heartbeat with that version
const beatFor = seen.beatVersions.find(([t, v]) => t >= tU && v === policy.version);
check('extra heartbeat right after a policy apply', !!beatFor && beatFor[0] - tU < 2000, beatFor ? `${beatFor[0] - tU} ms after the push, version ${beatFor[1]}` : 'none');

// Bedtime in real Chrome: the catch-all rule (with 127.0.0.1 in excludedRequestDomains) is accepted, site blocks survive,
// localhost stays reachable, other sites go to the bedtime page
setPolicy((p) => { p.bedtime = { enabled: true, start: '00:00', end: '00:00', days }; });
await sleep(700);
const dyn = await sw.evaluate(async () => (await chrome.declarativeNetRequest.getDynamicRules()).map((r) => r.action.redirect?.regexSubstitution ?? r.action.type));
check('bedtime rule accepted by Chrome alongside site blocks', dyn.some((x) => x.includes('why=bedtime')) && dyn.some((x) => x.includes('d=discord.com&')), JSON.stringify(dyn.map((x) => x.split('?')[1])));
await page.goto('https://example.com/').catch(() => {});
check('bedtime → example.com on the bedtime page', page.url().includes('why=bedtime'), page.url().slice(0, 90));
const bedTab = await ctx.newPage();
await bedTab.goto('https://example.com/?from=bedtime').catch(() => {});
// A throwaway local page (not :4000: Chrome's pooled keep-alive socket would stall closing the fake backend below)
const local = createServer((_q, res) => res.end('local ok')).listen(4100, '127.0.0.1');
await page.goto('http://127.0.0.1:4100/').catch(() => {});
check('bedtime leaves 127.0.0.1 (backend/dashboard) alone', page.url().startsWith('http://127.0.0.1:4100/') && (await page.textContent('body')) === 'local ok');
local.closeAllConnections(); local.close();
setPolicy((p) => { p.bedtime.enabled = false; });
await sleep(700);
await bedTab.waitForURL('https://example.com/?from=bedtime', { timeout: 3000 }).catch(() => {});
check('bedtime off → the block page returns to its site', bedTab.url() === 'https://example.com/?from=bedtime', bedTab.url().slice(0, 90));
await bedTab.close();

// Task 2.4: timer on a local stand-in site in Judge Demo Mode (30 min → 30 s), overlay, Ask Parent, grant
broadcast({ type: 'system', state: { ...system, judgeDemoMode: true } });
setPolicy((p) => { p.timers.push({ domain: 'social-feed.localhost', dailyLimitMin: 30 }); });
await sleep(800);
const feed = await ctx.newPage();
await feed.goto('http://social-feed.localhost:4000/');
await feed.bringToFront();
const tT = Date.now();
await feed.waitForFunction(() => !document.querySelector('shieldarc-timer')?.shadowRoot?.querySelector('.pill')?.hidden, null, { timeout: 8000 }).catch(() => {});
check('countdown pill visible on timed site', await feed.evaluate(() => !document.querySelector('shieldarc-timer')?.shadowRoot?.querySelector('.pill')?.hidden));
await feed.waitForURL(/why=timeup/, { timeout: 45000 }).catch(() => {});
check("time's up: SW moves the open tab to the block page", feed.url().includes('why=timeup'), `${((Date.now() - tT) / 1000).toFixed(1)} s · ${feed.url()}`);
check('usage sent as running total', seen.usage?.domain === 'social-feed.localhost' && seen.usage.seconds >= 30, JSON.stringify(seen.usage));
const feed2 = await ctx.newPage();
await feed2.goto('http://social-feed.localhost:4000/', { waitUntil: 'commit' }).catch(() => {});
check('new navigation hits the timeup redirect', feed2.url().includes('why=timeup'), feed2.url());
await feed2.waitForFunction(() => document.getElementById('leftChip')?.textContent?.includes('left'), null, { timeout: 3000 }).catch(() => {});
const card = await feed2.evaluate(() => [document.getElementById('usedMin')?.textContent, document.getElementById('leftChip')?.textContent]);
check('time-up card agrees with the block in judge mode (30m used of 30m, 0m left, marked demo)', card[1] === '0m left · demo' && card[0] === '30m', card.join(' · '));
await feed2.close();
await feed.bringToFront();
await sleep(500);
await feed.click('#ask');
await sleep(600);
check('ask from the time-up page reaches backend', seen.ask.at(-1)?.domain === 'social-feed.localhost', JSON.stringify(seen.ask.at(-1)));
const tG = Date.now();
broadcast({ type: 'permissionDecision', id: 'p2', approved: true, extraMin: 10, domain: 'social-feed.localhost' });
setPolicy((p) => p.grants.push({ domain: 'social-feed.localhost', extraMin: 10, dateKey: dk, expiresAt: new Date(Date.now() + 20000).toISOString() }));
await feed.waitForURL('http://social-feed.localhost:4000/', { timeout: 4000 }).catch(() => {});
check('approval returns the tab to the site', feed.url() === 'http://social-feed.localhost:4000/', `${Date.now() - tG} ms`);
await sleep(1500);
await feed.screenshot({ path: SHOT.replace('.png', '-timer.png') });

// demoReset: usage cleared and a lower-version re-seeded policy is accepted mid-connection
broadcast({ type: 'demoReset', at: new Date().toISOString() });
policy.version = 1; policy.grants = []; broadcast({ type: 'policy', policy });
await sleep(800);
const st = await sw.evaluate(async () => ({ usage: (await chrome.storage.local.get('usage')).usage, v: (await chrome.storage.local.get('policy')).policy?.version }));
check('demoReset clears usage and accepts the re-seeded policy', !st.usage && st.v === 1, JSON.stringify(st));
broadcast({ type: 'system', state: system });

// Spoofing: a content script / extension page must not be able to push a policy as if it were the backend
const spoofPage = await ctx.newPage();
await spoofPage.goto(`chrome-extension://${extId}/blocked.html?why=blocked&d=discord.com`);
await spoofPage.evaluate((pol) => chrome.runtime.sendMessage({ type: 'sa:server', msg: { type: 'policy', policy: { ...pol, version: 999, blockedDomains: [] } } }), policy);
await sleep(800);
const vNow = await sw.evaluate(async () => (await chrome.storage.local.get('policy')).policy?.version);
check('sa:server from a non-offscreen sender is ignored', vNow !== 999, `cached version ${vNow}`);
const forged = await spoofPage.evaluate(() => chrome.runtime.sendMessage({ type: 'sa:tick', host: 'social-feed.localhost', visible: true }));
check("sa:tick for another site's host is refused", forged === null, JSON.stringify(forged));
await spoofPage.close();

// Task 2.5: Shorts hider on the live site (needs internet; skipped if YouTube is unreachable)
const yt = await ctx.newPage();
const ytOk = await yt.goto('https://www.youtube.com/shorts/aqz-KE-bpKQ', { waitUntil: 'domcontentloaded', timeout: 15000 }).then(() => true).catch(() => false);
if (ytOk) {
  await yt.waitForURL(/\/watch\?v=aqz-KE-bpKQ/, { timeout: 8000 }).catch(() => {});
  check('/shorts/<id> becomes /watch?v=<id>', yt.url().includes('/watch?v=aqz-KE-bpKQ'), yt.url());
  check('shorts-hiding stylesheet injected', await yt.evaluate(() => !!document.getElementById('shieldarc-shorts')));
  setPolicy((p) => { p.shortsHider = false; });
  await sleep(800);
  check('turning shortsHider off removes the stylesheet live', await yt.evaluate(() => !document.getElementById('shieldarc-shorts')));
  setPolicy((p) => { p.shortsHider = true; });
} else log('SKIP shorts checks: youtube.com unreachable');
await yt.close();

// Fail closed: backend down → cached policy still enforced (discord stays blocked)
for (const c of clients) c.terminate();
await new Promise((r) => wss.close(r)); http.closeAllConnections(); await new Promise((r) => http.close(r));
await sleep(1500);
await page.goto('https://discord.com/').catch(() => {});
check('backend down → cached policy still blocks discord', blockedUrl());
await sleep(500);
check('block page shows offline state', (await page.textContent('#linkText')).includes('Offline'), await page.textContent('#linkText'));
const r = await page.evaluate(() => chrome.runtime.sendMessage({ type: 'sa:ask', domain: 'discord.com', reason: 'homework' }));
check('ask while offline reports not sent', r?.sent === false);

// Reconnect: offscreen backoff brings it back
seen.hello = 0; startServer();
const tR = Date.now();
while (!seen.hello && Date.now() - tR < 10000) await sleep(200);
check('reconnects after backend returns', seen.hello > 0, `${Date.now() - tR} ms`);

await ctx.close(); wss.close(); http.close();
const failed = results.filter((x) => x[0] === 'FAIL');
console.log(`\n${results.length - failed.length}/${results.length} checks passed · screenshot: ${SHOT}`);
process.exit(failed.length ? 1 : 0);
