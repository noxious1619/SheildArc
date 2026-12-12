// Starts `npm run dev` in every workspace that defines one, side by side.
// If one exits or you press Ctrl+C, all of them are stopped.
import { spawn } from 'node:child_process';
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const dirs = ['apps', 'packages'].flatMap((d) => (existsSync(d) ? readdirSync(d).map((n) => join(d, n)) : []));
const targets = dirs.filter((d) => {
  const pj = join(d, 'package.json');
  return existsSync(pj) && JSON.parse(readFileSync(pj, 'utf8')).scripts?.dev;
});
if (targets.length === 0) {
  console.log('No workspace has a dev script yet.');
  process.exit(0);
}

const children = targets.map((t) => {
  const child = spawn('npm', ['run', 'dev', '-w', t], { stdio: 'inherit', shell: true });
  child.on('exit', (code) => {
    console.log(`[dev] ${t} exited with ${code}; stopping the others`);
    stopAll(code ?? 1);
  });
  return child;
});

let stopping = false;
function stopAll(code) {
  if (stopping) return;
  stopping = true;
  for (const c of children) {
    if (c.exitCode !== null) continue;
    // npm runs through a shell on Windows, so kill the whole process tree.
    if (process.platform === 'win32') spawn('taskkill', ['/pid', String(c.pid), '/T', '/F'], { stdio: 'ignore' });
    else c.kill('SIGTERM');
  }
  setTimeout(() => process.exit(code), 500);
}
process.on('SIGINT', () => stopAll(0));
process.on('SIGTERM', () => stopAll(0));
