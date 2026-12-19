import type { Sensitivity } from '@shieldarc/shared';

export type Scores = Record<'Drawing' | 'Hentai' | 'Neutral' | 'Porn' | 'Sexy', number>;
export type Verdict = 'safe' | 'unsafe' | 'review';

// Tuned in Chromium on social-feed.localhost:4000/?scenario=tuning (Task 4.1, 16 Dec): swimwear scores Sexy 0.82–0.98,
// "legs on a dock" 0.66, so balanced T2 = 0.75 sits between them with margin. The puppy that scores Porn+Hentai 0.81
// stays a known false positive: loosening T1 past it would let real explicit images through.
export const THRESHOLDS: Record<Sensitivity, { porn: number; sexy: number }> = {
  strict: { porn: 0.35, sexy: 0.5 },
  balanced: { porn: 0.6, sexy: 0.75 },
};

/** Unsafe if Porn + Hentai ≥ T1 or Sexy ≥ T2. */
export function decide(s: Scores, sensitivity: Sensitivity): 'safe' | 'unsafe' {
  const t = THRESHOLDS[sensitivity];
  return s.Porn + s.Hentai >= t.porn || s.Sexy >= t.sexy ? 'unsafe' : 'safe';
}

/** An image whose bytes can't be read is never auto-unblurred. */
export const decideFetchFailure = (): Verdict => 'review';

export function verdictFor(r: { scores: Scores } | { error: string }, sensitivity: Sensitivity): Verdict {
  if (!('scores' in r) || !Object.values(r.scores).every(Number.isFinite)) return decideFetchFailure();
  return decide(r.scores, sensitivity);
}
