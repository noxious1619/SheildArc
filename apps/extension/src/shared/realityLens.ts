// Reality Lens (Task 6.4): anchoring the model's findings on the page's own text nodes (pure, so it's tested
// without a DOM). D17: a callout appears only where its words really are.
import { DARK_PATTERN_LABELS, findPhrase, type AlertInput, type RealityLensFinding } from '@shieldarc/shared';

export type Pos = [node: number, offset: number];
export type Anchor = { start: Pos; end: Pos };

/** Where `phrase` sits in a run of text nodes (concatenated in page order): start and end as [node, offset]. */
export function anchor(texts: readonly string[], phrase: string): Anchor | null {
  const at = findPhrase(texts.join(''), phrase);
  if (!at) return null;
  const pos = (i: number): Pos => {
    let n = 0;
    while (n < texts.length - 1 && i >= texts[n]!.length) i -= texts[n++]!.length;
    return [n, i];
  };
  const [en, eo] = pos(at.index + at.match.length - 1); // the node holding the last character
  return { start: pos(at.index), end: [en, eo + 1] };
}

/** The findings that can be anchored, with where; the rest are dropped. */
export function anchoredFindings<F extends RealityLensFinding>(texts: readonly string[], findings: readonly F[]): (F & { at: Anchor })[] {
  return findings.flatMap((f) => { const at = anchor(texts, f.phrase); return at ? [{ ...f, at }] : []; });
}

/** The parent's alert: the site and the kinds of pattern, never the page's text. */
export function lensAlert(findings: readonly Pick<RealityLensFinding, 'pattern'>[], host: string): AlertInput {
  const kinds = [...new Set(findings.map((f) => DARK_PATTERN_LABELS[f.pattern]))];
  return {
    severity: 'medium', source: 'realitylens', site: host,
    title: `${findings.length} dark pattern${findings.length === 1 ? '' : 's'} flagged`, detail: [host, ...kinds].join(' · '),
  };
}
