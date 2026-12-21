// Bundles the extension into dist/. `--watch` rebuilds TypeScript on change (static files are copied once).
import * as esbuild from 'esbuild';
import { cpSync, mkdirSync, rmSync } from 'node:fs';
import { copyVendor, stripCdn } from '../../scripts/copy-vendor.mjs';

const watch = process.argv.includes('--watch');
rmSync('dist', { recursive: true, force: true });
mkdirSync('dist/fonts', { recursive: true });
for (const [from, to] of [
  ['manifest.json', 'manifest.json'],
  ['src/offscreen/offscreen.html', 'offscreen.html'],
  ['src/pages/blocked.html', 'blocked.html'],
  ['src/pages/blocked.css', 'blocked.css'],
  ['src/pages/pin.html', 'pin.html'],
  ['src/pages/pin.css', 'pin.css'],
  ['src/content/blur.css', 'blur.css'],
  ['src/pages/breathing.html', 'breathing.html'],
  ['src/pages/breathing.css', 'breathing.css'],
  ['src/pages/popup.html', 'popup.html'],
  ['src/pages/popup.css', 'popup.css'],
]) cpSync(from, `dist/${to}`);
cpSync('icons', 'dist/icons', { recursive: true, filter: (f) => !f.endsWith('.svg') }); // brand mark; icon.svg is the source
copyVendor('dist'); // tesseract worker, core and English data for the offscreen OCR
for (const w of [400, 600, 700]) {
  cpSync(`../../node_modules/@fontsource/plus-jakarta-sans/files/plus-jakarta-sans-latin-${w}-normal.woff2`, `dist/fonts/pjs-${w}.woff2`);
}

const ctx = await esbuild.context({
  entryPoints: { sw: 'src/sw/index.ts', offscreen: 'src/offscreen/offscreen.ts', blocked: 'src/pages/blocked.ts', pin: 'src/pages/pin.ts', breathing: 'src/pages/breathing.ts', popup: 'src/pages/popup.ts' },
  bundle: true, format: 'esm', target: 'chrome121', outdir: 'dist', sourcemap: watch ? 'inline' : false, logLevel: 'info',
  minify: !watch, legalComments: 'none', // TF.js + the bundled model are ~7 MB unminified
  plugins: [{ name: 'no-cdn', setup: (b) => b.onEnd((r) => { if (!r.errors.length) stripCdn('dist/offscreen.js'); }) }], // tesseract.js defaults
});
// Content scripts are classic scripts, so they are bundled as IIFE.
const content = await esbuild.context({
  entryPoints: { timer: 'src/content/timerOverlay.ts', shorts: 'src/content/shorts.ts', blur: 'src/content/blur.ts', selfharm: 'src/content/selfHarm.ts', lookalike: 'src/content/lookalike.ts', supervisor: 'src/content/supervisor.ts', doxxing: 'src/content/doxxing.ts', realitylens: 'src/content/realityLens.ts' },
  bundle: true, format: 'iife', target: 'chrome121', outdir: 'dist', sourcemap: watch ? 'inline' : false, logLevel: 'info',
  minify: !watch, legalComments: 'none',
});
for (const c of [ctx, content]) {
  if (watch) await c.watch();
  else { await c.rebuild(); await c.dispose(); }
}
