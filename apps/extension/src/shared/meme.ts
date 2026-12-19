// Meme Shield (Task 6.5): which images are worth reading, whether the OCR text goes to the local LLM, and what the
// re-blur and the parent's alert say. Pure, so it's tested without OCR or a model.
import { memeChip, shouldCheckMeme, type AlertInput, type MemeCategory, type MemeResponse } from '@shieldarc/shared';

export { memeCandidate } from './memeSize';
/** Under 12 real characters there's nothing for the LLM to read. */
export const memeStep = (ocrText: string): 'check' | 'skip' => (shouldCheckMeme(ocrText) ? 'check' : 'skip');

export function memeOverlay(r: MemeResponse) {
  return { label: 'Meme Shield · OCR + Local LLM: Caught', chip: memeChip(r, r.keywordHits) };
}

const CATEGORY: Record<MemeCategory, string> = { hate: 'Hate', self_harm: 'Self-harm', bullying: 'Bullying', sexual: 'Sexual', none: 'Other' };

/** The category and whether the keyword filter would have missed it; never the meme's words or the model's reason. */
export function memeAlert(r: MemeResponse, host: string): AlertInput {
  return {
    severity: 'high', source: 'meme', site: host, title: 'Harmful meme hidden',
    detail: [host, CATEGORY[r.category], ...(memeChip(r, r.keywordHits) ? ['keyword filter missed it'] : [])].join(' · '),
  };
}
