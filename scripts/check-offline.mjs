// Offline audit (Task 7.2, D17, D23): fails if any shipped file references a non-local URL.
// Usage: node scripts/check-offline.mjs [dir ...]   (defaults to the built/served app folders)
import { readdirSync, readFileSync, statSync, existsSync } from 'node:fs';
import { join, extname } from 'node:path';

const DEFAULT_DIRS = ['apps/extension/dist', 'apps/dashboard/.next/static', 'apps/sandbox'];
const TEXT_EXT = new Set(['.js', '.mjs', '.cjs', '.html', '.css', '.json', '.svg', '.map']);
const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\]|[a-z0-9-]+\.localhost)$/;
// Hosts that appear in library strings/comments but are never fetched at runtime, plus help text we show.
// shortcut: allowlist is by host; tune it on the first real builds in Task 7.2.
const ALLOW = new Set(['www.w3.org', 'w3.org', 'github.com', 'react.dev', 'reactjs.org', 'nextjs.org', 'tensorflow.org',
  'www.tensorflow.org', 'opensource.org', 'findahelpline.com', 'telemanas.mohfw.gov.in', 'schema.org', 'json-schema.org',
  'developer.mozilla.org', 'fb.me', 'example.com',
  // TF.js WebGL shader sources carry citation comments (GLSL text, never fetched).
  'www.shadertoy.com', 'arxiv.org',
  // exifr compares XMP headers against this namespace name; tesseract.js package.json funding metadata.
  'ns.adobe.com', 'opencollective.com']);
const URL_RE = /https?:\/\/([a-z0-9.-]+|\[[0-9a-f:]+\])(?::\d+)?/gi;

const dirs = process.argv.length > 2 ? process.argv.slice(2) : DEFAULT_DIRS;
const hits = [];
function walk(p) {
  for (const name of readdirSync(p)) {
    const f = join(p, name);
    if (statSync(f).isDirectory()) { if (name !== 'node_modules') walk(f); continue; }
    if (!TEXT_EXT.has(extname(f)) || extname(f) === '.map') continue;
    const text = readFileSync(f, 'utf8');
    for (const m of text.matchAll(URL_RE)) {
      const host = m[1].toLowerCase();
      // One-letter hosts (https://a, https://x, http://n) are placeholders in bundled library code (core-js URL
      // feature tests, Next's navigation base): no real internet host is a single letter.
      if (!LOCAL.test(host) && !ALLOW.has(host) && host.length > 1) hits.push(`${f}: ${m[0]}`);
    }
  }
}
const scanned = dirs.filter((d) => existsSync(d));
scanned.forEach(walk);
if (hits.length) {
  console.error(`Offline audit FAILED: ${hits.length} non-local URL(s)\n` + [...new Set(hits)].slice(0, 50).join('\n'));
  process.exit(1);
}
console.log(`Offline audit passed (${scanned.length ? scanned.join(', ') : 'nothing built yet'}).`);
