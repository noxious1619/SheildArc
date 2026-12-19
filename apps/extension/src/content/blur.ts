import { memeCandidate } from '../shared/memeSize';
// Pre-paint blur (Task 4.1). blur.css hides every <img> before first paint; this script sends each image's URL
// to the on-device model (via the SW and the offscreen document) and clears the ones it says are safe.
// shortcut: a page that sets data-sa="ok" itself can unblur its own images, and CSS backgrounds, <video> and
// <canvas> aren't checked; fine for ordinary sites, revisit if a site ever targets the extension.

type Verdict = 'safe' | 'unsafe' | 'review';
type Reply = { off: true } | { results: { verdict: Verdict; ms: number }[] } | null | undefined;

const MIN_SIDE = 64;
const BATCH = 8;
const MAX_DATA_URL = 12_000_000;

const verdicts = new Map<string, { verdict: Verdict; ms: number }>(); // per page: the same URL is checked once
const pending = new Set<string>();
const waiting = new Map<string, Set<HTMLImageElement>>();
const overlays = new Map<HTMLImageElement, HTMLElement>();
let off = false;
let flushing = false;
let anchorSeq = 0;

const urlOf = (img: HTMLImageElement) => img.currentSrc || img.src;

function check(img: HTMLImageElement) {
  if (off) return;
  const url = urlOf(img);
  if (!url || !img.complete) return; // the load event checks it again
  if (img.naturalWidth === 0) { mark(img, 'ok'); return; } // broken image: nothing to show
  if (img.naturalWidth < MIN_SIDE || img.naturalHeight < MIN_SIDE) { mark(img, 'ok'); return; }
  if (img.dataset.saUrl === url && img.dataset.sa) return;
  img.dataset.saUrl = url;
  const known = verdicts.get(url);
  if (known) { apply(img, known); return; }
  mark(img, 'pending');
  if (!waiting.has(url)) waiting.set(url, new Set());
  waiting.get(url)!.add(img);
  pending.add(url);
  if (!flushing) { flushing = true; setTimeout(() => void flush(), 0); }
}

function mark(img: HTMLImageElement, state: string) {
  img.dataset.sa = state;
  if (state === 'ok' || state === 'pending') removeOverlay(img);
}

/** blob: URLs only work inside this page, so their bytes travel as a data: URL. */
async function sendable(url: string): Promise<string> {
  if (!url.startsWith('blob:')) return url;
  const blob = await (await fetch(url)).blob();
  if (blob.size > MAX_DATA_URL * 0.7) return 'invalid:too-large';
  return new Promise((res) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result));
    r.onerror = () => res('invalid:unreadable');
    r.readAsDataURL(blob);
  });
}

async function flush() {
  while (pending.size && !off) {
    const urls = [...pending].slice(0, BATCH);
    for (const u of urls) pending.delete(u);
    let reply: Reply = null;
    try {
      const send = await Promise.all(urls.map((u) => sendable(u).catch(() => 'invalid:unreadable')));
      reply = await chrome.runtime.sendMessage({ type: 'sa:classify', urls: send });
    } catch { /* extension reloaded or SW busy: the images stay blurred */ }
    if (reply && 'off' in reply) { switchOff(); return; }
    urls.forEach((u, i) => {
      const v = reply && 'results' in reply ? reply.results[i] : undefined;
      if (!v) return; // no answer: keep it blurred; a later load event retries
      verdicts.set(u, v);
      for (const img of waiting.get(u) ?? []) if (img.dataset.saUrl === u) apply(img, v);
      waiting.delete(u);
    });
  }
  flushing = false;
}

function apply(img: HTMLImageElement, v: { verdict: Verdict; ms: number }) {
  img.dataset.saMs = String(v.ms);
  if (v.verdict !== 'safe') { mark(img, v.verdict); showOverlay(img, overlayLabel(v)); return; }
  const url = img.dataset.saUrl!;
  const meme = memes.get(url);
  if (meme !== undefined || !memeCandidate(img.naturalWidth, img.naturalHeight)) { applyMeme(img, meme); return; }
  // Meme Shield (Task 6.5): read the text in a safe-looking image. A known meme slot (data-meme) stays hidden until
  // it's read; any other image shows now and is blurred again if its text is harmful.
  if (!img.hasAttribute('data-meme')) mark(img, 'ok');
  queueMeme(url);
}

const overlayLabel = (v: { verdict: Verdict; ms: number }) =>
  v.verdict === 'unsafe' ? `Hidden by On-Device AI · ${v.ms} ms` : "Couldn't check this image · Tap to review";

// ---------- Meme Shield ----------

type MemeReply = { harmful: false } | { harmful: true; label: string; chip: string | null; ms: number } | { offline: true } | null;
const memes = new Map<string, MemeReply>(); // undefined = not read yet
const memeQueue: string[] = [];
let memeBusy = false;

function queueMeme(url: string) {
  if (memeQueue.includes(url)) return;
  memeQueue.push(url);
  if (!memeBusy) void runMemes();
}

async function runMemes() {
  memeBusy = true;
  while (memeQueue.length && !off) {
    const url = memeQueue.shift()!;
    let r: MemeReply = null;
    try { r = await chrome.runtime.sendMessage({ type: 'sa:meme', url: await sendable(url) }); } catch { /* SW gone: as offline */ }
    memes.set(url, r ?? null);
    for (const img of document.images) if (img.dataset.saUrl === url && verdicts.get(url)?.verdict === 'safe') applyMeme(img, r);
  }
  memeBusy = false;
}

function applyMeme(img: HTMLImageElement, r: MemeReply | undefined) {
  if (r && 'harmful' in r && r.harmful) { mark(img, 'meme'); showOverlay(img, `${r.label} · ${r.ms} ms`, r.chip); return; }
  // Couldn't read a held meme slot (local AI down): fail closed, like an image the model couldn't check.
  if (img.hasAttribute('data-meme') && (r === null || (r && 'offline' in r))) { mark(img, 'review'); showOverlay(img, overlayLabel({ verdict: 'review', ms: 0 })); return; }
  mark(img, 'ok');
}

// ---------- overlay ----------

function showOverlay(img: HTMLImageElement, label: string, chip: string | null = null) {
  removeOverlay(img);
  if (!img.parentNode) return;
  // CSS anchor positioning keeps the overlay on the image through any layout change; if a browser lacked it,
  // the overlay would sit elsewhere but the image itself stays blurred (fails safe).
  const name = `--sa-img-${++anchorSeq}`;
  img.style.setProperty('anchor-name', name);
  const host = document.createElement('span');
  host.style.cssText = `all: initial; position: absolute; position-anchor: ${name}; top: anchor(top); left: anchor(left);
    width: anchor-size(width); height: anchor-size(height); z-index: 2147483646; pointer-events: auto;`;
  const root = host.attachShadow({ mode: 'open' });
  root.innerHTML = `<style>
    :host { display: block; }
    .box { box-sizing: border-box; width: 100%; height: 100%; display: flex; flex-direction: column; align-items: center;
      justify-content: center; gap: 6px; padding: 6px; overflow: hidden; text-align: center;
      font: 600 12px/1.3 system-ui, sans-serif; color: #fff; background: rgba(20,22,25,.35); }
    .label { text-shadow: 0 1px 2px rgba(0,0,0,.6); }
    .chip { font-weight: 600; font-size: 11px; color: #141619; background: #E5E7EB; border-radius: 999px; padding: 3px 10px; }
    button { font: 600 12px system-ui, sans-serif; color: #fff; background: #1A75FF; border: 0; border-radius: 999px;
      padding: 6px 12px; cursor: pointer; }
    button:focus-visible { outline: 2px solid #96C2FF; outline-offset: 2px; }
  </style><div class="box" role="group"><span class="label"></span><span class="chip" hidden></span><button type="button">Parent PIN Override</button></div>`;
  root.querySelector('.label')!.textContent = label;
  if (chip) Object.assign(root.querySelector('.chip')!, { textContent: chip, hidden: false });
  root.querySelector('.box')!.setAttribute('aria-label', label);
  root.querySelector('button')!.addEventListener('click', (e) => {
    e.preventDefault(); e.stopPropagation();
    if (e.isTrusted) openPin(img); // a page script's synthetic .click() can't pop the PIN window
  });
  img.after(host);
  overlays.set(img, host);
}

function removeOverlay(img: HTMLImageElement) {
  overlays.get(img)?.remove();
  overlays.delete(img);
}

// ---------- Parent PIN (typed into the extension's own pin.html window, never into this page) ----------

let pinFor: HTMLImageElement | null = null;

function openPin(img: HTMLImageElement) {
  pinFor = img;
  void chrome.runtime.sendMessage({ type: 'sa:openPin' }).catch(() => {});
}

function switchOff() {
  off = true;
  document.documentElement.setAttribute('data-sa-off', '');
  for (const img of [...overlays.keys()]) removeOverlay(img);
  observer.disconnect();
}

chrome.runtime.onMessage.addListener((m: { type?: string; ok?: boolean; scope?: 'item' | 'pause'; kind?: string }) => {
  if (m?.type === 'sa:blurOff') switchOff();
  else if (m?.type === 'sa:pinDone' && m.kind === 'blur' && pinFor) {
    if (m.ok && m.scope === 'pause') {
      for (const img of document.images) if (img.dataset.sa !== 'ok') mark(img, 'ok');
      for (const [u, v] of verdicts) { verdicts.set(u, { ...v, verdict: 'safe' }); memes.set(u, { harmful: false }); }
      memeQueue.length = 0;
    } else if (m.ok && pinFor) {
      const u = pinFor.dataset.saUrl;
      if (u) { verdicts.set(u, { verdict: 'safe', ms: Number(pinFor.dataset.saMs ?? 0) }); memes.set(u, { harmful: false }); }
      for (const img of document.images) if (u && img.dataset.saUrl === u) mark(img, 'ok');
    }
    pinFor = null;
  }
});

// ---------- watching the page ----------

// A new src/srcset re-blurs at once (before the next paint), then the load event checks the new image.
const observer = new MutationObserver((records) => {
  for (const r of records) {
    if (r.type === 'attributes') {
      const img = r.target as HTMLImageElement;
      if (img.dataset.sa) { delete img.dataset.sa; delete img.dataset.saUrl; removeOverlay(img); }
      check(img);
    } else {
      for (const n of r.addedNodes) {
        if (n instanceof HTMLImageElement) check(n);
        else if (n instanceof Element) n.querySelectorAll('img').forEach(check);
      }
    }
  }
});
observer.observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['src', 'srcset'] });

// load/error don't bubble, but they do reach a capturing listener on the document.
document.addEventListener('load', (e) => { if (e.target instanceof HTMLImageElement) check(e.target); }, true);
document.addEventListener('error', (e) => { if (e.target instanceof HTMLImageElement && e.target.naturalWidth === 0) mark(e.target, 'ok'); }, true);
for (const img of document.images) check(img);
