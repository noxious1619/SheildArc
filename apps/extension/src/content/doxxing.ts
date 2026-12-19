// Pre-send anti-doxxing (Task 6.6). Registered on compose pages while antiDoxxing is on.
// A photo is checked on this laptop (EXIF GPS with exifr, text with the offscreen OCR); the caption goes only to the
// local backend. Sanitize redraws the photo (which drops all EXIF), pixelates the ID region and swaps the caption.
import { findPii, type CaptionResponse, type PiiKind } from '@shieldarc/shared';
import exifr from 'exifr';
import { captionPlan, piiRegions, type CaptionPlan, type Region } from '../shared/doxxing';

type Ocr = { text: string; blocks: { bbox: Region['bbox']; words: { text: string; conf: number; bbox: Region['bbox'] }[] }[]; width: number; height: number; ms: number } | { error: string; ms: number };
type PhotoInfo = { file: File; gps: { latitude: number; longitude: number } | null; regions: Region[]; ocrMs: number; ocrError?: string };

const checks = new WeakMap<File, Promise<PhotoInfo>>();
const MAX_FILE = 20 * 1024 * 1024;
let bypass = false; // our own re-dispatched events and submits pass straight through

const readDataUrl = (f: Blob) => new Promise<string>((ok, fail) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => fail(r.error); r.readAsDataURL(f); });

function checkPhoto(file: File): Promise<PhotoInfo> {
  let p = checks.get(file);
  if (!p) {
    p = (async () => {
      const gps = await exifr.gps(file).catch(() => undefined);
      const o = file.size <= MAX_FILE
        ? ((await chrome.runtime.sendMessage({ type: 'sa:ocrImage', src: await readDataUrl(file) }).catch(() => null)) as Ocr | null)
        : { error: 'photo too large to read', ms: 0 };
      const regions = o && 'blocks' in o ? piiRegions(o) : [];
      return { file, gps: gps && Number.isFinite(gps.latitude) ? { latitude: gps.latitude, longitude: gps.longitude } : null, regions, ocrMs: o?.ms ?? 0, ...(!o ? { ocrError: 'no reply' } : 'error' in o ? { ocrError: o.error } : {}) };
    })();
    checks.set(file, p);
    void p.then((i) => { if (i.ocrError) checks.delete(file); }); // a failed read is retried by the next check
  }
  return p;
}
const photoRisky = (i: PhotoInfo) => !!i.gps || i.regions.length > 0;

// ---- sanitize ----
async function sanitize(info: PhotoInfo, blurRegions: boolean): Promise<File> {
  const bmp = await createImageBitmap(info.file, { imageOrientation: 'from-image' });
  const c = document.createElement('canvas');
  c.width = bmp.width;
  c.height = bmp.height;
  const g = c.getContext('2d')!;
  g.drawImage(bmp, 0, 0); // a canvas redraw keeps pixels only: GPS and every other EXIF field are gone
  if (blurRegions) for (const r of info.regions) {
    const w = Math.max(1, r.bbox.x1 - r.bbox.x0), h = Math.max(1, r.bbox.y1 - r.bbox.y0);
    // Pixelate (1/24 size, scaled back up), then blur: the printed text can't be read back.
    const t = document.createElement('canvas');
    t.width = Math.max(1, Math.round(w / 24));
    t.height = Math.max(1, Math.round(h / 24));
    t.getContext('2d')!.drawImage(c, r.bbox.x0, r.bbox.y0, w, h, 0, 0, t.width, t.height);
    g.save();
    g.beginPath(); g.rect(r.bbox.x0, r.bbox.y0, w, h); g.clip();
    g.imageSmoothingEnabled = false;
    g.filter = `blur(${Math.max(6, Math.round(h / 12))}px)`;
    g.drawImage(t, 0, 0, t.width, t.height, r.bbox.x0, r.bbox.y0, w, h);
    g.restore();
  }
  bmp.close();
  const blob = await new Promise<Blob>((ok, fail) => c.toBlob((b) => (b ? ok(b) : fail(new Error('encode failed'))), 'image/jpeg', 0.92));
  return new File([blob], info.file.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' });
}
function setFile(input: HTMLInputElement, f: File | null) {
  const dt = new DataTransfer();
  if (f) dt.items.add(f);
  input.files = dt.files;
  bypass = true;
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
  bypass = false;
}

// ---- modal ----
const KIND: Record<PiiKind, string> = { phone: 'Phone Number', aadhaar: 'Aadhaar Number', email: 'Email', pincode: 'PIN Code', id_number: 'School ID Badge', address: 'Home Address' };
const CSS = `:host{all:initial}*{box-sizing:border-box;font-family:'Plus Jakarta Sans',system-ui,sans-serif}
.back{position:fixed;inset:0;z-index:2147483646;background:rgba(20,22,25,.55);display:grid;place-items:center;padding:16px;overflow:auto}
.m{width:min(1100px,100%);background:#fff;border-radius:28px;box-shadow:0 30px 80px rgba(0,0,0,.35);color:#141619}
.hd{padding:26px 30px 18px;border-bottom:1px solid #E5E7EB;position:relative}
.chip{display:inline-flex;gap:6px;align-items:center;font-size:13px;font-weight:700;letter-spacing:.03em;padding:5px 12px;border-radius:999px}
.amber{background:#FEF3C7;color:#92400E}.red{background:#FEE2E2;color:#B91C1C}.green{background:#DCFCE7;color:#15803D}.blue{background:#E8F1FF;color:#163A7A}
h2{margin:12px 0 4px;font-size:28px;letter-spacing:-.01em}.sub{margin:0;color:#6B7280}
.x{position:absolute;right:24px;top:22px;width:40px;height:40px;border-radius:50%;border:1px solid #E5E7EB;background:#F8FAFC;font-size:18px;cursor:pointer}
.body{margin:18px 30px;padding:18px;background:#F1F3F7;border-radius:22px;display:grid;grid-template-columns:1fr 1fr;gap:16px}
@media(max-width:820px){.body{grid-template-columns:1fr}}
.card{background:#fff;border:1px solid #E5E7EB;border-radius:20px;padding:18px}
.ct{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:12px}.ct b{font-size:18px}.mono{font-family:ui-monospace,Consolas,monospace;color:#6B7280;font-size:13px}.sp{flex:1}
.pic{position:relative;border-radius:16px;overflow:hidden;background:#E2E8F0}.pic img{display:block;width:100%}
.box{position:absolute;border:3px solid #EF4444;border-radius:8px;background:rgba(239,68,68,.12)}
.lab.r{right:-3px}.lab{position:absolute;transform:translateY(-110%);white-space:nowrap;background:#FEE2E2;color:#B91C1C;border:1px solid #FCA5A5;font-size:12px;font-weight:700;padding:3px 8px;border-radius:999px}
.line{display:flex;align-items:center;gap:10px;margin-top:10px;padding:12px 14px;border:1px solid #E5E7EB;border-radius:14px;font-size:14px}
.line small{display:block;color:#6B7280;font-size:12px}
.tg{margin-left:auto;width:46px;height:26px;border-radius:999px;background:#1A75FF;border:0;position:relative;cursor:pointer;flex:none}
.tg::after{content:'';position:absolute;top:3px;left:23px;width:20px;height:20px;border-radius:50%;background:#fff;transition:left .15s}
.tg[aria-checked=false]{background:#CBD5E1}.tg[aria-checked=false]::after{left:3px}
.det{border:1px solid #E5E7EB;border-radius:16px;padding:14px;font-size:17px;line-height:1.6}
.det .h{font-size:12px;letter-spacing:.06em;color:#6B7280;display:block;margin-bottom:4px}
mark{background:#FEF3C7;color:#92400E;border-radius:6px;padding:1px 3px;text-decoration:underline 2px #F59E0B}
.rw{margin-top:12px;border:1.5px solid #96C2FF;background:#F5F9FF;border-radius:16px;padding:14px}
.rw p{margin:10px 0;color:#163A7A;font-size:17px}.chips{display:flex;gap:8px;flex-wrap:wrap;border-top:1px solid #DCE7FA;padding-top:10px}
.c2{font-size:13px;color:#163A7A;background:#fff;border-radius:999px;padding:3px 10px}
.bar{margin:0 30px;display:flex;gap:10px;align-items:center;flex-wrap:wrap;background:#141619;color:#fff;border-radius:16px;padding:12px 18px;font-size:14px}
.dot{width:9px;height:9px;border-radius:50%;background:#22C55E}.bar .mono{color:#96C2FF}
.ft{display:flex;align-items:center;gap:14px;padding:18px 30px 26px}
button.btn{font:inherit;font-weight:700;font-size:16px;border-radius:999px;padding:12px 24px;cursor:pointer;border:1.5px solid #D1D5DB;background:#fff;color:#141619}
button.link{border:0;background:none;color:#6B7280;font-weight:500}button.pri{margin-left:auto;background:#1A75FF;border-color:#1A75FF;color:#fff}
button:focus-visible{outline:2px solid #1A75FF;outline-offset:2px}`;

type Choice = { action: 'cancel' | 'edit' | 'sanitize'; blur: boolean; rewrite: boolean };

function modal(info: PhotoInfo | null, caption: string | null, plan: CaptionPlan | null, captionMs: number | null, photoOnly: boolean): Promise<Choice> {
  return new Promise((done) => {
    const host = document.createElement('shieldarc-doxxing');
    const root = host.attachShadow({ mode: 'open' });
    const leaks = (info?.regions.length ?? 0) + (info?.gps ? 1 : 0);
    root.innerHTML = `<style>${CSS}</style><div class="back"><div class="m" role="dialog" aria-modal="true" aria-labelledby="t">
      <div class="hd"><span class="chip amber">⏸ POST PAUSED BEFORE UPLOAD</span><h2 id="t">Hold on: personal details spotted before posting</h2>
        <p class="sub">Nothing has been uploaded yet. Review or sanitize with one click.</p><button class="x" id="x" aria-label="Close">✕</button></div>
      <div class="body">
        <section class="card" id="photo"><div class="ct"><b>Photo Upload Check</b><span class="mono" id="fname"></span><span class="sp"></span><span class="chip red" id="leaks"></span></div>
          <div class="pic" id="pic"><img id="img" alt="Your photo"></div><div id="plines"></div></section>
        <section class="card" id="cap"><div class="ct"><b>Draft Caption Check</b><span class="sp"></span><span class="chip amber" id="risks"></span></div>
          <div class="det"><span class="h">DETECTED IN YOUR DRAFT</span><span id="draft"></span></div>
          <div class="rw" id="rwbox"><div class="ct" style="margin:0"><span class="chip green" id="rwlabel">✓ SAFE REWRITE READY</span><span class="sp"></span><button class="tg" id="rwt" role="switch" aria-checked="true" aria-label="Use the safe rewrite"></button></div>
            <p id="rw"></p><div class="chips" id="chips"></div></div></section>
      </div>
      <div class="bar"><span class="dot"></span>Checked on this laptop before leaving the browser<span class="sp"></span><span class="mono" id="ms"></span><span class="chip green">Zero content uploaded</span></div>
      <div class="ft"><button class="btn" id="cancel">${photoOnly ? 'Remove Photo' : 'Cancel Post'}</button>${photoOnly ? '' : '<button class="btn link" id="edit">Keep Editing</button>'}
        <button class="btn pri" id="go">${photoOnly ? 'Sanitize &amp; Use Photo →' : 'Sanitize &amp; Post Safely →'}</button></div>
    </div></div>`;
    const $ = (id: string) => root.getElementById(id)!;
    let blur = true, rewrite = true;
    // Photo card
    if (info && photoRisky(info)) {
      $('fname').textContent = info.file.name;
      $('leaks').textContent = `${leaks} Visual Leak${leaks === 1 ? '' : 's'}`;
      const img = $('img') as HTMLImageElement;
      img.src = URL.createObjectURL(info.file);
      img.onload = () => {
        for (const r of info.regions) {
          const k = img.clientWidth / img.naturalWidth;
          const b = document.createElement('div');
          b.className = 'box';
          Object.assign(b.style, { left: `${r.bbox.x0 * k}px`, top: `${r.bbox.y0 * k}px`, width: `${(r.bbox.x1 - r.bbox.x0) * k}px`, height: `${(r.bbox.y1 - r.bbox.y0) * k}px` });
          const l = document.createElement('span');
          l.className = (r.bbox.x0 + r.bbox.x1) / 2 > img.naturalWidth / 2 ? 'lab r' : 'lab'; // keep the label inside the photo
          l.textContent = `${r.kinds.map((x) => KIND[x]).join(' + ')} · ${r.conf}% OCR`;
          b.append(l);
          $('pic').append(b);
        }
      };
      const lines = $('plines');
      if (info.regions.length) {
        lines.insertAdjacentHTML('beforeend', `<div class="line"><span><b>Auto-Blur ID Badge Region</b><small>Replaces the file on this laptop before upload</small></span><button class="tg" id="bt" role="switch" aria-checked="true" aria-label="Auto-blur the ID region"></button></div>`);
        $('bt').addEventListener('click', () => { blur = !blur; $('bt').setAttribute('aria-checked', String(blur)); });
      }
      if (info.gps) {
        const l = document.createElement('div');
        l.className = 'line';
        l.innerHTML = '<span><b>GPS location in the photo</b><small></small></span><span class="chip green">Removed on sanitize</span>';
        l.querySelector('small')!.textContent = `Saved inside the file: ${info.gps.latitude.toFixed(3)}, ${info.gps.longitude.toFixed(3)}`;
        lines.append(l);
      }
    } else $('photo').remove();
    // Caption card
    if (caption && plan?.risky) {
      $('risks').textContent = `${plan.spans.length} ${plan.offline ? 'Detail' : 'Context Risk'}${plan.spans.length === 1 ? '' : 's'}`;
      const draft = $('draft');
      let rest = caption;
      for (const s of plan.spans) {
        const i = rest.indexOf(s);
        if (i < 0) continue;
        draft.append(rest.slice(0, i));
        const m = document.createElement('mark');
        m.textContent = s;
        draft.append(m);
        rest = rest.slice(i + s.length);
      }
      draft.append(rest);
      $('rw').textContent = plan.rewrite;
      if (plan.offline) {
        $('rwlabel').textContent = 'LOCAL AI ENGINE OFFLINE · DETAILS MASKED';
        $('rwlabel').className = 'chip blue';
      }
      for (const c of plan.chips) { const e = document.createElement('span'); e.className = 'c2'; e.textContent = `✓ ${c}`; $('chips').append(e); }
      $('rwt').addEventListener('click', () => { rewrite = !rewrite; $('rwt').setAttribute('aria-checked', String(rewrite)); });
    } else $('cap').remove();
    if (!root.querySelector('.card')) { done({ action: 'sanitize', blur: false, rewrite: false }); return; }
    $('ms').textContent = [info ? `${info.ocrMs} ms On-Device OCR` : '', captionMs !== null ? `${captionMs} ms Local LLM` : ''].filter(Boolean).join(' · ') || 'On-Device AI';
    const close = (action: Choice['action']) => (e: Event) => { if (!e.isTrusted) return; host.remove(); done({ action, blur, rewrite }); };
    $('go').addEventListener('click', close('sanitize'));
    $('cancel').addEventListener('click', close('cancel'));
    $('x').addEventListener('click', close(photoOnly ? 'cancel' : 'edit'));
    root.getElementById('edit')?.addEventListener('click', close('edit'));
    document.documentElement.append(host);
    ($('go') as HTMLButtonElement).focus();
  });
}

// ---- flows ----
const formOf = (input: HTMLInputElement) => {
  const f = input.form;
  const caption = f?.querySelector<HTMLTextAreaElement>('textarea');
  return f && caption ? { form: f, caption } : null;
};

// 1) Compose forms (photo + caption, like the sandbox): check at submit.
document.addEventListener('submit', (e) => {
  if (bypass) return;
  const form = e.target as HTMLFormElement;
  const input = form.querySelector<HTMLInputElement>('input[type="file"]');
  const caption = form.querySelector<HTMLTextAreaElement>('textarea');
  if (!input && !caption) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  void (async () => {
    const file = input?.files?.[0]?.type.startsWith('image/') ? input.files[0] : null;
    const text = caption?.value.trim() ?? '';
    const [info, cap] = await Promise.all([
      file ? checkPhoto(file) : null,
      text ? (findPii(text).length || text.length > 12 ? chrome.runtime.sendMessage({ type: 'sa:caption', text: text.slice(0, 1000) }).catch(() => 'offline') : null) : null,
    ]) as [PhotoInfo | null, CaptionResponse | 'offline' | null];
    const plan = text && cap ? captionPlan(text, cap) : null;
    const risky = (info && photoRisky(info)) || plan?.risky;
    if (risky) {
      const c = await modal(info, text, plan, cap && cap !== 'offline' ? cap.ms : null, false);
      if (c.action === 'edit') return;
      if (c.action === 'cancel') { if (input) setFile(input, null); if (caption) caption.value = ''; return; }
      if (info && input && photoRisky(info)) setFile(input, await sanitize(info, c.blur));
      if (plan?.risky && c.rewrite && caption) { caption.value = plan.rewrite; caption.dispatchEvent(new Event('input', { bubbles: true })); }
      void chrome.runtime.sendMessage({
        type: 'sa:doxxAlert', gps: !!info?.gps, photoKinds: c.blur ? [...new Set(info?.regions.flatMap((r) => r.kinds) ?? [])] : [],
        captionKinds: plan && c.rewrite ? plan.kinds : [], contextRisks: plan && c.rewrite ? plan.contextRisks : 0,
      }).catch(() => {});
    }
    bypass = true;
    form.requestSubmit();
    bypass = false;
  })();
}, true);

// 2) Sites without such a form (live single-page apps): hold a selected photo until it's checked. Both `input` (fires
// first) and `change` are stopped, and the input is emptied (no events) so the site can't read `files` meanwhile.
// shortcut: drag-and-drop and paste uploads don't pass through a file input and aren't held; cover them per live site.
const pending = new WeakMap<HTMLInputElement, File>(); // the newest pick waiting for its check
const running = new WeakSet<HTMLInputElement>();
const hold = (e: Event) => {
  const input = e.target;
  if (bypass || !(input instanceof HTMLInputElement) || input.type !== 'file' || formOf(input)) return;
  const file = input.files?.[0];
  if (running.has(input)) {
    // A new pick while one is being checked: empty it too and check it next (the newest pick wins).
    e.stopImmediatePropagation();
    if (file) { pending.set(input, file); input.files = new DataTransfer().files; }
    return;
  }
  if (!file?.type.startsWith('image/')) return;
  e.stopImmediatePropagation();
  pending.set(input, file);
  input.files = new DataTransfer().files;
  running.add(input);
  void (async () => {
    try {
      for (let f = pending.get(input); f; f = pending.get(input)) {
        pending.delete(input);
        if (!f.type.startsWith('image/')) { setFile(input, f); continue; }
        const info = await checkPhoto(f);
        if (pending.has(input)) continue; // superseded while being read
        if (!photoRisky(info)) { setFile(input, f); continue; }
        const c = await modal(info, null, null, null, true);
        if (pending.has(input)) continue;
        if (c.action !== 'sanitize') { setFile(input, null); continue; }
        setFile(input, await sanitize(info, c.blur));
        void chrome.runtime.sendMessage({ type: 'sa:doxxAlert', gps: !!info.gps, photoKinds: c.blur ? [...new Set(info.regions.flatMap((r) => r.kinds))] : [], captionKinds: [], contextRisks: 0 }).catch(() => {});
      }
    } finally { running.delete(input); }
  })();
};
document.addEventListener('input', hold, true);
document.addEventListener('change', hold, true);

// Start reading a photo as soon as it's picked, so the check at submit is quick.
document.addEventListener('change', (e) => {
  const input = e.target as HTMLInputElement;
  const f = input instanceof HTMLInputElement && input.type === 'file' ? input.files?.[0] : undefined;
  if (f?.type.startsWith('image/') && formOf(input)) void checkPhoto(f);
}, true);
