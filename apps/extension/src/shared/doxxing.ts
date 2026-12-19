// Pre-send anti-doxxing (Task 6.6): pure decisions for the compose guard. Personal details never leave the page;
// only the caption goes to the local backend, and the parent's alert names kinds, never values.
import { findPhrase, findPii, maskPii, type AlertInput, type CaptionResponse, type PiiKind } from '@shieldarc/shared';

type Box = { x0: number; y0: number; x1: number; y1: number };
type Block = { bbox: Box; words: { text: string; conf: number; bbox: Box }[] };
export type Region = { bbox: Box; kinds: PiiKind[]; conf: number };

const PAD = 0.15; // of the region's size, so the blur covers the edges of the printed text
const NEAR_CONF = 60; // a neighbouring word joins the region only if OCR is this sure of it (busy photos make noise words)

type Word = Block['words'][number];
const union = (ws: readonly Word[]): Box => ({
  x0: Math.min(...ws.map((w) => w.bbox.x0)), y0: Math.min(...ws.map((w) => w.bbox.y0)),
  x1: Math.max(...ws.map((w) => w.bbox.x1)), y1: Math.max(...ws.map((w) => w.bbox.y1)),
});

/**
 * Where a personal detail is printed in the photo: the words of each regex hit, grown to the confident words printed
 * right next to them (a badge's name and school line), padded and clamped. OCR blocks can't be used as they are: on a
 * busy photo tesseract may put the whole picture in one block.
 */
export function piiRegions(o: { blocks: readonly Block[]; width: number; height: number }): Region[] {
  const out: Region[] = [];
  for (const b of o.blocks) {
    let text = '';
    const at = b.words.map((w) => { const s = text.length; text += w.text + ' '; return [s, s + w.text.length] as const; });
    for (const h of findPii(text)) {
      const hitWords = b.words.filter((_, i) => at[i]![0] < h.index + h.match.length && h.index < at[i]![1]);
      if (!hitWords.length) continue;
      const lineH = Math.max(...hitWords.map((w) => w.bbox.y1 - w.bbox.y0));
      const cluster = new Set(hitWords);
      for (let grew = true; grew;) {
        grew = false;
        const box = union([...cluster]);
        for (const w of b.words) {
          if (cluster.has(w) || w.conf < NEAR_CONF) continue;
          const dx = Math.max(0, w.bbox.x0 - box.x1, box.x0 - w.bbox.x1), dy = Math.max(0, w.bbox.y0 - box.y1, box.y0 - w.bbox.y1);
          if (dx <= 2 * lineH && dy <= 2.2 * lineH) { cluster.add(w); grew = true; }
        }
      }
      const ws = [...cluster], u = union(ws);
      const px = (u.x1 - u.x0) * PAD, py = (u.y1 - u.y0) * PAD;
      const bbox = { x0: Math.max(0, u.x0 - px), y0: Math.max(0, u.y0 - py), x1: Math.min(o.width, u.x1 + px), y1: Math.min(o.height, u.y1 + py) };
      const conf = Math.round(ws.reduce((s, w) => s + w.conf, 0) / ws.length);
      const same = out.find((r) => r.bbox.x0 < bbox.x1 && bbox.x0 < r.bbox.x1 && r.bbox.y0 < bbox.y1 && bbox.y0 < r.bbox.y1);
      if (same) {
        same.bbox = { x0: Math.min(same.bbox.x0, bbox.x0), y0: Math.min(same.bbox.y0, bbox.y0), x1: Math.max(same.bbox.x1, bbox.x1), y1: Math.max(same.bbox.y1, bbox.y1) };
        if (!same.kinds.includes(h.kind)) same.kinds.push(h.kind);
      } else out.push({ bbox, kinds: [h.kind], conf });
    }
  }
  return out;
}

const KIND_LABEL: Record<PiiKind, string> = {
  phone: 'phone number', aadhaar: 'Aadhaar number', email: 'email', pincode: 'PIN code', id_number: 'ID number', address: 'address',
};
const cap = (s: string) => s[0]!.toUpperCase() + s.slice(1);

export type CaptionPlan = { risky: boolean; offline: boolean; spans: string[]; rewrite: string; chips: string[]; kinds: PiiKind[]; contextRisks: number };

/** What the caption card shows: highlights (in the caption's own words, page order), the rewrite, and what it removed. */
export function captionPlan(caption: string, r: CaptionResponse | 'offline'): CaptionPlan {
  const hits = findPii(caption);
  const kinds = [...new Set(hits.map((h) => h.kind))];
  const model = r === 'offline' ? [] : r.spans.map((s) => findPhrase(caption, s)).filter((m): m is { index: number; match: string } => !!m);
  const regex = hits.map((h) => ({ index: h.index, match: h.match }));
  // Context risks are the model's spans that aren't (inside) a regex hit.
  const context = model.filter((m) => !regex.some((h) => m.index < h.index + h.match.length && h.index < m.index + m.match.length));
  const all = [...regex, ...context].sort((a, b) => a.index - b.index);
  const rewrite = r === 'offline' ? maskPii(caption, hits) : maskPii(r.safeRewrite); // a rewrite can't keep a regex hit
  const chips = [...kinds.map((k) => `${cap(KIND_LABEL[k])} removed`), ...(context.length ? [`${context.length} context risk${context.length > 1 ? 's' : ''} removed`] : [])];
  return { risky: all.length > 0 || (r !== 'offline' && r.risky), offline: r === 'offline', spans: all.map((m) => m.match), rewrite, chips, kinds, contextRisks: context.length };
}

/** The parent's alert: what kinds of detail were removed, never the details. */
export function alertFor(f: { gps: boolean; photoKinds: readonly PiiKind[]; captionKinds: readonly PiiKind[]; contextRisks: number }): AlertInput {
  const parts = [
    ...(f.gps ? ['GPS location'] : []),
    ...f.photoKinds.map((k) => `${KIND_LABEL[k]} in photo`),
    ...f.captionKinds.map((k) => `${KIND_LABEL[k]} in caption`),
    ...(f.contextRisks ? [`${f.contextRisks} context risk${f.contextRisks > 1 ? 's' : ''}`] : []),
  ];
  const title = f.gps && f.photoKinds.length ? 'Location and ID removed before posting' : f.gps ? 'Location removed before posting' : 'Personal details removed before posting';
  return { severity: 'high', source: 'doxxing', title, detail: cap(parts.join(' · ')) };
}
