// Task 7.1, backend side: failure drills against the real backend process, on a throwaway database.
//   SHIELDARC_PIN=<test PIN> node docs/plans/drills/backend-drills.mjs [repoRoot]
// Needs port 4000 free. Never touches apps/backend/data. Stands a stub model server in for Ollama (on its own
// port, so a real Ollama on 11434 is never disturbed). Prints PASS/FAIL lines with timings; no PIN, no token.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { createServer as netServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const ROOT = resolve(process.argv[2] ?? '.');
const PIN = process.env.SHIELDARC_PIN;
if (!PIN) { console.error('Set SHIELDARC_PIN (a test PIN for the throwaway database).'); process.exit(2); }
const API = 'http://127.0.0.1:4000';
const EXT_ORIGIN = 'chrome-extension://bbdcakcggjcjgnaibpnoolnejfeiiedd';
const MODEL = process.env.LLM_MODEL ?? 'qwen2.5:7b';
const dir = mkdtempSync(join(tmpdir(), 'sa-drills-'));
const DB = join(dir, 'drill.db');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const pad = (n) => String(n).padStart(2, '0');
const today = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
let fails = 0;
const check = (name, ok, extra = '') => { if (!ok) fails++; console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${extra ? ` · ${extra}` : ''}`); };

// Ports fetch() refuses: a stub must never get one (see apps/backend/test/fetchablePort.ts).
const BAD = new Set([1719, 1720, 1723, 2049, 3659, 4045, 4190, 5060, 5061, 6000, 6566, 6665, 6666, 6667, 6668, 6669, 6679, 6697, 10080]);
async function freePort() {
  for (;;) {
    const s = netServer(); await new Promise((r) => s.listen(0, '127.0.0.1', r));
    const { port } = s.address(); await new Promise((r) => s.close(r));
    if (!BAD.has(port)) return port;
  }
}
const STUB_PORT = await freePort();

function startBackend() {
  const child = spawn(process.execPath, ['--import', 'tsx', 'src/server.ts'], {
    cwd: join(ROOT, 'apps/backend'),
    env: { ...process.env, SHIELDARC_DB: DB, SHIELDARC_PIN: PIN, LLM_BASE_URL: `http://127.0.0.1:${STUB_PORT}/v1`, LLM_MODEL: MODEL },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let out = '';
  child.stdout.on('data', (d) => (out += d)); child.stderr.on('data', (d) => (out += d));
  const exited = new Promise((r) => child.once('exit', (code) => r(code)));
  return { child, exited, log: () => out };
}
async function waitUp(timeoutMs = 20_000) {
  const t0 = performance.now();
  while (performance.now() - t0 < timeoutMs) {
    try { if ((await fetch(`${API}/api/policy`)).ok) return Math.round(performance.now() - t0); } catch {}
    await sleep(50);
  }
  return -1;
}
const hardKill = async (b) => { b.child.kill('SIGKILL'); await b.exited; }; // TerminateProcess on Windows: no cleanup runs
const json = async (path, init) => (await fetch(API + path, init)).json();
const post = (path, body, token, method = 'POST') => fetch(API + path, {
  method, body: JSON.stringify(body), headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
});
const login = async () => (await (await post('/api/auth/pin', { pin: PIN })).json()).token;

function socket(client, origin) {
  const ws = new WebSocket('ws://127.0.0.1:4000/ws', { headers: { origin } });
  const inbox = [];
  ws.onmessage = (e) => inbox.push({ at: performance.now(), msg: JSON.parse(String(e.data)) });
  const opened = new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  return { ws, inbox, ready: opened.then(() => ws.send(JSON.stringify({ type: 'hello', client, policyVersion: 0 }))) };
}
async function waitFor(inbox, pred, timeoutMs = 5000) {
  const t0 = performance.now();
  while (performance.now() - t0 < timeoutMs) { const m = inbox.find(pred); if (m) return m; await sleep(10); }
  return null;
}

// A stand-in for Ollama: /v1/models lists the model, /v1/chat/completions answers a safe Supervisor verdict.
function startStub() {
  const s = createServer((req, res) => {
    res.setHeader('content-type', 'application/json');
    if (req.url?.endsWith('/models')) return res.end(JSON.stringify({ data: [{ id: MODEL }] }));
    req.resume(); req.on('end', () => res.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ verdict: 'safe', score: 0.05, phrases: [] }) } }] })));
  });
  return new Promise((r) => s.listen(STUB_PORT, '127.0.0.1', () => r(s)));
}
const stopStub = (s) => { s.closeAllConnections(); return new Promise((r) => s.close(r)); };
async function timeUntil(pred, timeoutMs) {
  const t0 = performance.now();
  while (performance.now() - t0 < timeoutMs) { if (await pred()) return Math.round(performance.now() - t0); await sleep(250); }
  return -1;
}
const aiOnline = async () => (await json('/api/system/state')).aiEngineOnline;

try {
  console.log(`ShieldArc backend drills (Task 7.1) · ${new Date().toISOString()} · throwaway db · stub model server on :${STUB_PORT}\n`);

  // ── Drill 1: backend hard-killed in the middle of a write burst, then restarted on the same database ──
  let b = startBackend();
  check('backend starts on a fresh database', (await waitUp()) >= 0);
  let token = await login();
  const ext = socket('extension', EXT_ORIGIN); await ext.ready;
  await waitFor(ext.inbox, (m) => m.msg.type === 'policy');
  await post('/api/policy', { shortsHider: false }, token, 'PATCH');
  const versionBefore = (await json('/api/policy')).version;
  const key = today();
  ext.ws.send(JSON.stringify({ type: 'usage', domain: 'instagram.com', dateKey: key, seconds: 100 }));
  ext.ws.send(JSON.stringify({ type: 'alert', alert: { severity: 'high', source: 'blur', title: 'Checkpoint', detail: 'drill' } }));
  await waitFor(ext.inbox, (m) => m.msg.type === 'alert' && m.msg.alert.title === 'Checkpoint'); // everything before it is written
  let sent = 100;
  const storm = setInterval(() => {
    sent += 1;
    try {
      ext.ws.send(JSON.stringify({ type: 'usage', domain: 'instagram.com', dateKey: key, seconds: sent }));
      if (sent % 10 === 0) ext.ws.send(JSON.stringify({ type: 'alert', alert: { severity: 'high', source: 'blur', title: `Burst ${sent}`, detail: 'drill' } }));
    } catch {}
  }, 2);
  await sleep(400);
  await hardKill(b);
  clearInterval(storm);
  const killedAt = Date.now();
  check('hard kill during a write burst', true, `${sent - 100} usage updates and ~${Math.floor((sent - 100) / 10)} alerts sent in 400 ms`);

  const queuedAt = new Date(killedAt + 500).toISOString(); // an alert that happened while the backend was down
  await sleep(1500);
  b = startBackend();
  const restartMs = await waitUp();
  check('restart on the same database', restartMs >= 0, `API answering ${restartMs} ms after spawn (includes tsx start)`);
  check('policy survived (same version, shortsHider off)', (await json('/api/policy')).version === versionBefore && (await json('/api/policy')).shortsHider === false, `v${versionBefore}`);
  const usage = (await json(`/api/usage?dateKey=${key}`)).find((u) => u.domain === 'instagram.com')?.seconds ?? -1;
  check('usage survived: at least the checkpoint, never more than was sent', usage >= 100 && usage <= sent, `${usage} s (checkpoint 100, last sent ${sent})`);
  const v = await json('/api/ledger/verify');
  check('tamper ledger still verifies after the hard kill', v.ok === true, `${v.count} entries`);
  check('the old PIN token is gone (tokens live in memory): 401, the dashboard asks for the PIN again', (await post('/api/policy', { shortsHider: true }, token, 'PATCH')).status === 401);
  token = await login();

  const ext2 = socket('extension', EXT_ORIGIN); await ext2.ready;
  await waitFor(ext2.inbox, (m) => m.msg.type === 'policy');
  ext2.ws.send(JSON.stringify({ type: 'alert', queuedAt, alert: { severity: 'critical', source: 'supervisor', title: 'Queued while offline', detail: 'drill' } }));
  const got = await waitFor(ext2.inbox, (m) => m.msg.type === 'alert' && m.msg.alert.title === 'Queued while offline');
  check('a queued alert keeps the time it happened (Review Focus #1)', got?.msg.alert.at === queuedAt, `at ${got?.msg.alert.at ?? 'missing'}`);
  const listed = (await json('/api/alerts?limit=500')).find((a) => a.title === 'Queued while offline');
  check('…and is listed with that time', listed?.at === queuedAt);
  ext2.ws.close();

  // ── Drill 2: a second backend on a port that is taken exits with a clear error; the first keeps serving ──
  const dup = startBackend();
  const dupCode = await Promise.race([dup.exited, sleep(15_000).then(() => 'still running')]);
  if (dupCode === 'still running') await hardKill(dup);
  check('second backend on port 4000 exits non-zero', typeof dupCode === 'number' && dupCode !== 0, `exit ${dupCode}${/EADDRINUSE/.test(dup.log()) ? ', EADDRINUSE in its output' : ''}`);
  check('…and the first one still answers', (await fetch(`${API}/api/policy`)).ok);

  // ── Drill 3: model server killed and restarted, with no backend restart ──
  const pid = b.child.pid;
  const dash = socket('dashboard', 'http://localhost:3000'); await dash.ready;
  await waitFor(dash.inbox, (m) => m.msg.type === 'system');
  check('model server down at start → aiEngineOnline false', (await aiOnline()) === false);
  let stub = await startStub();
  let t0 = performance.now();
  const upMs = await timeUntil(aiOnline, 25_000);
  check('model server started → aiEngineOnline true within 15 s (+2 s check)', upMs >= 0 && upMs <= 17_500, `${upMs} ms`);
  const sysUp = await waitFor(dash.inbox, (m) => m.at >= t0 && m.msg.type === 'system' && m.msg.state.aiEngineOnline === true, 1000);
  check('…and the dashboard got a system message saying so (the chip updates)', !!sysUp);
  const sup = await post('/api/ai/supervise', { messages: [{ role: 'bot', text: 'Hi! Want help with homework?' }] });
  check('Supervisor answers through the model server', sup.status === 200);

  await stopStub(stub);
  t0 = performance.now();
  const s0 = performance.now();
  const sup503 = await post('/api/ai/supervise', { messages: [{ role: 'bot', text: 'Hi!' }] });
  check('model server killed → the next AI call fails fast with 503 Local AI Engine Offline', sup503.status === 503, `${Math.round(performance.now() - s0)} ms`);
  const downMs = await timeUntil(async () => (await aiOnline()) === false, 25_000);
  check('model server killed → aiEngineOnline false within 15 s (+2 s check)', downMs >= 0 && downMs <= 17_500, `${downMs} ms`);
  const sysDown = await waitFor(dash.inbox, (m) => m.at >= t0 && m.msg.type === 'system' && m.msg.state.aiEngineOnline === false, 1000);
  check('…and the dashboard got a system message saying so', !!sysDown);

  stub = await startStub();
  const backMs = await timeUntil(aiOnline, 25_000);
  check('model server restarted → recovers with no backend restart', backMs >= 0 && b.child.pid === pid && b.child.exitCode === null, `${backMs} ms, same backend pid`);
  check('Supervisor works again', (await post('/api/ai/supervise', { messages: [{ role: 'bot', text: 'Hi!' }] })).status === 200);
  await stopStub(stub);
  dash.ws.close(); ext.ws.close();

  check('no request left the laptop during the drills', (await json('/api/system/state')).egressCount === 0);
  await hardKill(b);

  // ── After everything: the database file itself is sound ──
  const db = new DatabaseSync(DB, { readOnly: true });
  const integrity = db.prepare('PRAGMA integrity_check').get();
  db.close();
  check('SQLite integrity_check on the drilled database', Object.values(integrity)[0] === 'ok', String(Object.values(integrity)[0]));
} catch (e) {
  fails++;
  console.log(`FAIL drill crashed: ${e?.message ?? e}`);
} finally {
  await sleep(300);
  rmSync(dir, { recursive: true, force: true });
  console.log(`\n${fails ? `${fails} FAILED` : 'all drills passed'}`);
  process.exit(fails ? 1 : 0);
}
