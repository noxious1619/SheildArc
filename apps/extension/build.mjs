// Bundles the extension into dist/. `--watch` rebuilds TypeScript on change (static files are copied once).
import * as esbuild from 'esbuild';
import { cpSync, mkdirSync, rmSync } from 'node:fs';

const watch = process.argv.includes('--watch');
rmSync('dist', { recursive: true, force: true });
mkdirSync('dist/fonts', { recursive: true });
for (const [from, to] of [
  ['manifest.json', 'manifest.json'],
  ['src/offscreen/offscreen.html', 'offscreen.html'],
  ['src/pages/blocked.html', 'blocked.html'],
  ['src/pages/blocked.css', 'blocked.css'],
]) cpSync(from, `dist/${to}`);
for (const w of [400, 600, 700]) {
  cpSync(`../../node_modules/@fontsource/plus-jakarta-sans/files/plus-jakarta-sans-latin-${w}-normal.woff2`, `dist/fonts/pjs-${w}.woff2`);
}

const ctx = await esbuild.context({
  entryPoints: { sw: 'src/sw/index.ts', offscreen: 'src/offscreen/offscreen.ts', blocked: 'src/pages/blocked.ts' },
  bundle: true, format: 'esm', target: 'chrome121', outdir: 'dist', sourcemap: watch ? 'inline' : false, logLevel: 'info',
});
if (watch) await ctx.watch();
else { await ctx.rebuild(); await ctx.dispose(); }
