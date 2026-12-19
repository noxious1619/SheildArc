// Task 7.1 "Ollama killed" drill against the REAL Ollama. Starts a backend on a throwaway database (port 4000 must
// be free), then watches while a person quits Ollama from the tray and starts it again from the Start menu.
//   SHIELDARC_PIN=<test PIN> node docs/plans/drills/ollama-restart-watch.mjs .
// Prints timestamps only, and stops by itself once the engine is back (or after 9 minutes).
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const ROOT = process.argv[2]; const PIN = process.env.SHIELDARC_PIN;
const dir = mkdtempSync(join(tmpdir(), 'sa-ollama-drill-'));
const b = spawn(process.execPath, ['--import', 'tsx', 'src/server.ts'], { cwd: join(ROOT, 'apps/backend'), env: { ...process.env, SHIELDARC_DB: join(dir, 'd.db'), SHIELDARC_PIN: PIN }, stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ts = () => new Date().toTimeString().slice(0, 8) + '.' + String(Date.now() % 1000).padStart(3, '0');
const pid = b.pid; let stop = false;
process.on('SIGTERM', () => { stop = true; }); process.on('SIGINT', () => { stop = true; });
const ollamaUp = () => fetch('http://127.0.0.1:11434/api/version', { signal: AbortSignal.timeout(800) }).then((r) => r.ok, () => false);
const aiOnline = () => fetch('http://127.0.0.1:4000/api/system/state').then((r) => r.json()).then((s) => s.aiEngineOnline, () => null);
const sup = async () => { const s = performance.now(); const r = await fetch('http://127.0.0.1:4000/api/ai/supervise', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ messages: [{ role: 'bot', text: 'Hi! Want help with homework?' }] }) }); return `${r.status} in ${Math.round(performance.now() - s)} ms`; };
let o = null, a = null, tDown = 0, tUp = 0;
const end = Date.now() + 9 * 60_000;
console.log(`${ts()} watcher started, backend pid ${pid}`);
while (!stop && Date.now() < end) {
  const [no, na] = await Promise.all([ollamaUp(), aiOnline()]);
  if (no !== o) { console.log(`${ts()} OLLAMA ${no ? 'UP' : 'DOWN'}`); if (no === false) { tDown = Date.now(); console.log(`${ts()}   supervise right after: ${await sup()}`); } else if (o === false) tUp = Date.now(); o = no; }
  if (na !== a && na !== null) {
    const since = na === false && tDown ? ` (${((Date.now() - tDown) / 1000).toFixed(1)} s after Ollama went down)` : na === true && tUp ? ` (${((Date.now() - tUp) / 1000).toFixed(1)} s after Ollama came back)` : '';
    console.log(`${ts()} aiEngineOnline ${na}${since}`); a = na;
    if (na === true && tUp) { console.log(`${ts()}   supervise after recovery: ${await sup()}; backend pid still ${pid}, exitCode ${b.exitCode}`); console.log('DRILL COMPLETE'); break; }
  }
  await sleep(250);
}
b.kill('SIGKILL'); await sleep(500); rmSync(dir, { recursive: true, force: true }); console.log(`${ts()} watcher stopped`); process.exit(0);
