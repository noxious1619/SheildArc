// Starts `npm run dev` in every workspace that defines one, side by side.
import { spawn } from 'node:child_process';
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const dirs = ['apps', 'packages'].flatMap((d) => existsSync(d) ? readdirSync(d).map((n) => join(d, n)) : []);
const targets = dirs.filter((d) => {
  const pj = join(d, 'package.json');
  return existsSync(pj) && JSON.parse(readFileSync(pj, 'utf8')).scripts?.dev;
});
if (targets.length === 0) { console.log('No workspace has a dev script yet.'); process.exit(0); }
for (const t of targets) {
  const child = spawn('npm', ['run', 'dev', '-w', t], { stdio: 'inherit', shell: true });
  child.on('exit', (code) => console.log(`[dev] ${t} exited with ${code}`));
}
