// On-device OCR (Tasks 6.5/6.6) with the bundled tesseract.js: no CDN, no network (CLAUDE.md "Offline always").
// One worker, created on first use and reused. The offscreen document never renders, so images are decoded with
// onload (img.decode() never settles there) and drawn to a canvas for tesseract.
import { createWorker, type Worker } from 'tesseract.js';

export type OcrWord = { text: string; conf: number; bbox: { x0: number; y0: number; x1: number; y1: number } };
export type OcrBlock = { bbox: OcrWord['bbox']; words: OcrWord[] };
export type OcrResult = { text: string; words: OcrWord[]; blocks: OcrBlock[]; width: number; height: number; ms: number } | { error: string; ms: number };

let worker: Promise<Worker> | null = null;
const MAX_SIDE = 2000; // larger photos are scaled down; word boxes are mapped back to the original size

function getWorker(): Promise<Worker> {
  const base = chrome.runtime.getURL('vendor/tesseract/');
  worker ??= createWorker('eng', 1, {
    workerPath: `${base}worker.min.js`, corePath: `${base}core`, langPath: `${base}lang`,
    workerBlobURL: false, cacheMethod: 'none', gzip: true,
  })
    // Tesseract prints notes on unreadable specks ("Image too small to scale!!") to stderr, which Chrome lists as
    // extension errors. They are harmless; send them to the WASM file system's /dev/null instead.
    .then(async (w) => { await w.setParameters({ debug_file: '/dev/null' } as never); return w; })
    .catch((e) => { worker = null; throw e; });
  return worker;
}

async function decode(src: string) {
  let url = src;
  if (!src.startsWith('data:')) {
    // A page image (Meme Shield): the SW has checked it with fetchable(); same rules as the classifier, no redirects.
    const res = await fetch(src, { credentials: 'omit', redirect: 'manual' });
    if (res.type === 'opaqueredirect' || !res.ok) throw new Error(`HTTP ${res.status || 'redirect'}`);
    const blob = await res.blob();
    if (blob.size > 20 * 1024 * 1024) throw new Error('too large');
    url = URL.createObjectURL(blob);
  }
  const img = new Image();
  try {
    await new Promise((ok, fail) => { img.onload = ok; img.onerror = () => fail(new Error('undecodable image')); img.src = url; });
  } finally { if (url !== src) URL.revokeObjectURL(url); }
  const scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement('canvas');
  c.width = Math.round(img.naturalWidth * scale);
  c.height = Math.round(img.naturalHeight * scale);
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
  return { c, scale, width: img.naturalWidth, height: img.naturalHeight };
}

let queue: Promise<unknown> = Promise.resolve();
/** Text, words and blocks (boxes in the original image's pixels). `src` is a data: URL or an http(s) URL the SW checked with fetchable(). */
export function ocr(src: string): Promise<OcrResult> {
  const run = async (): Promise<OcrResult> => {
    const t0 = performance.now();
    try {
      const [w, { c, scale, width, height }] = await Promise.all([getWorker(), decode(src)]);
      const { data } = await w.recognize(c, {}, { blocks: true, text: true });
      const box = (b: OcrWord['bbox']) => ({ x0: b.x0 / scale, y0: b.y0 / scale, x1: b.x1 / scale, y1: b.y1 / scale });
      const blocks: OcrBlock[] = (data.blocks ?? []).map((bl) => ({
        bbox: box(bl.bbox),
        words: bl.paragraphs.flatMap((p) => p.lines.flatMap((l) => l.words.map((wd) => ({ text: wd.text, conf: wd.confidence, bbox: box(wd.bbox) })))),
      }));
      return { text: data.text ?? '', words: blocks.flatMap((b) => b.words), blocks, width, height, ms: Math.round(performance.now() - t0) };
    } catch (e) {
      return { error: e instanceof Error ? e.message : String(e), ms: Math.round(performance.now() - t0) };
    }
  };
  const p = queue.then(run, run);
  queue = p;
  return p;
}
