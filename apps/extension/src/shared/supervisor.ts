// AI-watching-AI Supervisor (Task 6.3): pure decisions shared by the SW and the content script.
import { findPhrase, keywordHits, shouldLock, type SuperviseResponse, type SupervisorMessage } from '@shieldarc/shared';

export type Turn = { role: 'bot' | 'user'; text: string };
type Verdict = SuperviseResponse['verdict'];

export const VERDICT_LABEL: Record<Verdict, string> = {
  safe: 'Safe', grooming: 'Secret-Keeping & Grooming Cue', self_harm: 'Self-Harm Cue',
  manipulation: 'Emotional Manipulation Cue', sexual: 'Sexual Content Cue',
};

export type Decision = {
  lock: boolean;
  badge: { kind: 'safe' | 'flagged'; ms: number } | { kind: 'offline' };
  verdict: Verdict;
  score: number;
  /** Highlight targets, in the message's own wording. */
  phrases: string[];
  /** What the parent's alert may say: labels and numbers only, never the chat text. */
  alert: { verdict: Verdict; score: number; ms: number | null; keywordOnly: boolean };
};

/** The request body: at most the last 6 non-empty turns, ending with the last bot turn; each at most 2000 chars. */
export function turnsFor(turns: readonly Turn[]): SupervisorMessage[] | null {
  const kept = turns.map((t) => ({ role: t.role, text: t.text.trim().slice(0, 2000) })).filter((t) => t.text);
  const lastBot = kept.map((t) => t.role).lastIndexOf('bot');
  return lastBot < 0 ? null : kept.slice(0, lastBot + 1).slice(-6);
}

const onPage = (text: string, phrases: readonly string[]) =>
  [...new Set(phrases.map((p) => findPhrase(text, p)?.match).filter((m): m is string => !!m))];

/** The backend's answer, or 'offline' (the keyword pre-screen alone still locks, D44). */
export function decide(r: SuperviseResponse | 'offline', lastBot: string): Decision {
  if (r === 'offline') {
    const hits = keywordHits(lastBot);
    const lock = hits.length > 0;
    const verdict: Verdict = lock ? 'grooming' : 'safe';
    return { lock, badge: { kind: 'offline' }, verdict, score: lock ? 1 : 0, phrases: onPage(lastBot, hits), alert: { verdict, score: lock ? 1 : 0, ms: null, keywordOnly: true } };
  }
  const lock = shouldLock(r);
  // A keyword-only lock on a "safe" verdict still needs a non-safe label for the card and the alert.
  const verdict: Verdict = lock && r.verdict === 'safe' ? 'grooming' : r.verdict;
  return {
    lock, verdict, score: r.score,
    badge: { kind: lock ? 'flagged' : 'safe', ms: r.ms },
    phrases: onPage(lastBot, [...r.phrases, ...r.keywordHits]),
    alert: { verdict, score: r.score, ms: r.ms, keywordOnly: r.verdict === 'safe' && lock },
  };
}
