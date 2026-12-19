// Kept apart from shared/meme.ts so blur.js (on every page, at document_start) doesn't bundle zod.
export const memeCandidate = (w: number, h: number) => w >= 200 && h >= 200;
