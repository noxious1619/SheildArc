// Copies the offline OCR files into the extension build (Tasks 6.5/6.6). Nothing is fetched at runtime: CLAUDE.md "Offline always".
// tesseract.js 7: the worker script, the core folder's six *.wasm.js variants (it picks one by CPU features and OEM),
// and the English LSTM data (best_int, gzipped).
import { cpSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

// tesseract's fallback defaults point at a CDN. We always pass local paths, but if one were ever missing the fallback
// must fail on this laptop, not fetch: point it at a local path that doesn't exist. Also keeps check:offline strict.
export const CDN = /https:\/\/cdn\.jsdelivr\.net\/npm\//g;
export const NO_CDN = '/vendor/no-cdn/';
export function stripCdn(file) {
  const s = readFileSync(file, 'utf8'), out = s.replace(CDN, NO_CDN);
  if (out !== s) writeFileSync(file, out);
}

export function copyVendor(outDir) {
  const require = createRequire(new URL('../apps/extension/package.json', import.meta.url));
  const dir = (pkg) => dirname(require.resolve(`${pkg}/package.json`));
  const dest = join(outDir, 'vendor/tesseract');
  mkdirSync(join(dest, 'core'), { recursive: true });
  mkdirSync(join(dest, 'lang'), { recursive: true });
  cpSync(join(dir('tesseract.js'), 'dist/worker.min.js'), join(dest, 'worker.min.js'));
  stripCdn(join(dest, 'worker.min.js'));
  const core = dir('tesseract.js-core');
  const variants = readdirSync(core).filter((f) => f.endsWith('.wasm.js'));
  if (variants.length !== 6) throw new Error(`expected 6 tesseract core variants, found ${variants.length}`);
  for (const f of variants) cpSync(join(core, f), join(dest, 'core', f));
  cpSync(join(dir('@tesseract.js-data/eng'), '4.0.0_best_int/eng.traineddata.gz'), join(dest, 'lang/eng.traineddata.gz'));
  return dest;
}

if (import.meta.url === `file:///${process.argv[1]?.replace(/\\/g, '/')}`) console.log(copyVendor(process.argv[2] ?? 'apps/extension/dist'));
