import './rafShim'; // before TF.js: see rafShim.ts
import * as tf from '@tensorflow/tfjs';
import { load, type NSFWJS } from 'nsfwjs/core';
import { MobileNetV2Model } from 'nsfwjs/models/mobilenet_v2';
import type { Scores } from '../shared/blurDecision';

export type ClassifyResult = { scores: Scores; ms: number } | { error: string; ms: number };

const MAX_BYTES = 20 * 1024 * 1024;
const MAX_SIDE = 448; // the model looks at 224×224; a smaller canvas keeps big photos fast
let model: Promise<NSFWJS> | undefined;

/** Loads the bundled model once (offline, D35) and runs one warm-up pass so the first real image is fast. */
export function loadModel(): Promise<NSFWJS> {
  model ??= (async () => {
    await tf.ready();
    const m = await load('MobileNetV2', { modelDefinitions: [MobileNetV2Model] });
    const c = document.createElement('canvas');
    c.width = c.height = 224;
    await m.classify(c, 5);
    return m;
  })();
  model.catch(() => { model = undefined; }); // a failed load can be retried by the next image
  return model;
}

// One image at a time: bounded GPU memory, and timings that measure this image, not a queue.
let chain: Promise<unknown> = Promise.resolve();

export function classify(url: string): Promise<ClassifyResult> {
  const run = async (): Promise<ClassifyResult> => {
    let m: NSFWJS;
    try { m = await loadModel(); } // waiting for the cold load is not part of an image's ms
    catch (e) { return { error: `model: ${e instanceof Error ? e.message : String(e)}`, ms: 0 }; }
    const t0 = performance.now();
    try {
      // No redirects: a public URL must not bounce us to a private address the SW's fetchable() check never saw.
      // An image behind a redirect is answered 'review' (stays blurred, Tap to review).
      const res = await fetch(url, { credentials: 'omit', redirect: 'manual' });
      if (res.type === 'opaqueredirect') throw new Error('redirect not followed');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const blob = await res.blob();
      if (blob.size > MAX_BYTES) throw new Error('too large');
      // An <img> decodes every format the page could show, SVG included (createImageBitmap rejects SVG).
      const src = URL.createObjectURL(blob);
      const img = new Image();
      // Not img.decode(): like requestAnimationFrame, it never settles in an offscreen document (measured).
      try {
        await new Promise((ok, fail) => { img.onload = ok; img.onerror = () => fail(new Error('undecodable image')); img.src = src; });
      } finally { URL.revokeObjectURL(src); }
      const w = img.naturalWidth || 224, h = img.naturalHeight || 224;
      const k = Math.min(1, MAX_SIDE / Math.max(w, h));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(w * k));
      c.height = Math.max(1, Math.round(h * k));
      c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
      const preds = await m.classify(c, 5);
      const scores = { Drawing: 0, Hentai: 0, Neutral: 0, Porn: 0, Sexy: 0 } as Scores;
      for (const p of preds) scores[p.className as keyof Scores] = p.probability;
      return { scores, ms: Math.round(performance.now() - t0) };
    } catch (e) {
      return { error: e instanceof Error ? e.message : String(e), ms: Math.round(performance.now() - t0) };
    }
  };
  const next = chain.then(run, run);
  chain = next.catch(() => {});
  return next;
}
