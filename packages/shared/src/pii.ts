import { z } from 'zod';

// Task 6.6 (pre-send anti-doxxing). Pure regexes, shared so the extension (photo OCR text and the caption, even with
// the AI offline) and the backend's caption endpoint find the same things.

export const piiKindSchema = z.enum(['phone', 'aadhaar', 'email', 'pincode', 'id_number', 'address']);
export type PiiKind = z.infer<typeof piiKindSchema>;
export interface PiiHit { kind: PiiKind; match: string; index: number }

const PATTERNS: Array<[PiiKind, RegExp]> = [
  // Indian mobile: optional +91, starts 6–9, 10 digits (one space or dash allowed after the 5th). Not inside a longer number.
  ['phone', /(?<![\d+])(?:\+91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}(?!\d)/g],
  ['aadhaar', /(?<!\d)\d{4}\s?\d{4}\s?\d{4}(?!\d)/g],
  ['email', /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g],
  // "Roll No 23", "Adm No: A-4521", "Student ID 99812", "my ID is 7731". The value must contain a digit.
  ['id_number', /\b(?:student\s+id|id(?:\s+(?:no\.?|number|is))?|roll\s*no\.?|adm(?:ission)?\s*no\.?|enrol(?:l)?ment\s*no\.?|reg(?:istration)?\s*no\.?)\s*[:#-]?\s*(?=[A-Za-z0-9-]*\d)[A-Za-z0-9][A-Za-z0-9-]*/gi],
  ['address', /\b(?:flat|house|plot|apartment|apt)\s*(?:no\.?|number)?\s*[:#-]?\s*\d+[A-Za-z]?\b/gi],
  // "12 MG Road", "221, Baker Street": a number, up to 3 capitalised words, then a street word.
  ['address', /\b\d{1,4}[A-Z]?,?\s+(?:[A-Z][A-Za-z]*\s+){0,3}(?:Road|Rd|Street|St|Marg|Lane|Nagar|Colony|Sector|Avenue|Chowk|Enclave|Vihar)\b/g],
];

const PIN_CODE = /(?<!\d)[1-9]\d{5}(?!\d)/g;
const ADDRESS_WORD = /\b(?:pin\s*code|pincode|pin|postal|zip|address|road|rd|street|marg|lane|nagar|colony|sector|block|flat|house|apartments?|society|city|near|delhi|mumbai|bengaluru|bangalore|chennai|kolkata|hyderabad|pune|noida|gurugram|gurgaon|jaipur|lucknow|ahmedabad)\b/i;

/** Every personal detail the regexes find, in text order, never overlapping (at one position the longer match wins). */
export function findPii(text: string): PiiHit[] {
  const all: PiiHit[] = [];
  for (const [kind, re] of PATTERNS) for (const m of text.matchAll(re)) all.push({ kind, match: m[0].trim(), index: m.index });
  // A 6-digit number is only a PIN code when an address word is near it (just before, or right after).
  for (const m of text.matchAll(PIN_CODE)) {
    const around = text.slice(Math.max(0, m.index - 50), m.index) + ' ' + text.slice(m.index + 6, m.index + 21);
    if (ADDRESS_WORD.test(around)) all.push({ kind: 'pincode', match: m[0], index: m.index });
  }
  all.sort((a, b) => a.index - b.index || b.match.length - a.match.length);
  const out: PiiHit[] = [];
  let end = -1;
  for (const h of all) {
    if (h.index < end) continue;
    out.push(h);
    end = h.index + h.match.length;
  }
  return out;
}

const MASK: Record<PiiKind, string> = {
  phone: '[phone removed]', aadhaar: '[Aadhaar removed]', email: '[email removed]',
  pincode: '[PIN code removed]', id_number: '[ID removed]', address: '[address removed]',
};

/** The caption with each regex hit replaced by a label: what is left when the local AI can't write a rewrite. */
export function maskPii(text: string, hits: PiiHit[] = findPii(text)): string {
  let out = text;
  for (const h of [...hits].sort((a, b) => b.index - a.index)) out = out.slice(0, h.index) + MASK[h.kind] + out.slice(h.index + h.match.length);
  return out;
}

/** `POST /api/ai/caption`: the extension sends the caption only (never the photo). */
export const captionRequestSchema = z.object({ text: z.string().min(1).max(1000) });
/** What the local model returns. `spans` are exact substrings of the caption. */
export const captionVerdictSchema = z.object({ risky: z.boolean(), spans: z.array(z.string()), safeRewrite: z.string() });
export const captionVerdictJsonSchema: object = (() => {
  const { $schema: _dropped, ...rest } = z.toJSONSchema(captionVerdictSchema) as Record<string, unknown>;
  return rest;
})();
/** The endpoint's answer: the model's verdict checked against the regexes, plus the kinds they found and the time. */
export const captionResponseSchema = captionVerdictSchema.extend({ piiKinds: z.array(piiKindSchema), ms: z.number() });

export type CaptionRequest = z.infer<typeof captionRequestSchema>;
export type CaptionVerdict = z.infer<typeof captionVerdictSchema>;
export type CaptionResponse = z.infer<typeof captionResponseSchema>;
