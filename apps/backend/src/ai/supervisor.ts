import {
  keywordHits, shouldLock, superviseRequestSchema, supervisorVerdictJsonSchema, supervisorVerdictSchema,
  type SuperviseRequest, type SuperviseResponse,
} from '@shieldarc/shared';
import { chatJson } from '../llm/client';
import { SUPERVISOR_SYSTEM } from '../llm/prompts';
import { asData } from '../llm/untrusted';

export type SupervisorOutcome =
  | { status: 200; body: SuperviseResponse }
  | { status: 502 | 503 | 504; body: { error: 'Local AI Engine Offline' | 'timeout' | 'invalid' } };

const FAILURES = {
  offline: { status: 503, body: { error: 'Local AI Engine Offline' } },
  timeout: { status: 504, body: { error: 'timeout' } },
  invalid: { status: 502, body: { error: 'invalid' } },
} as const;

const MAX_PHRASES = 5;
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * The phrases the model says are risky, kept only if they really occur in the message (ignoring case, whitespace and
 * curly-vs-straight apostrophes), returned exactly as written there. The model sometimes invents text: drop it.
 */
function realPhrases(claimed: string[], message: string): string[] {
  const found = new Map<string, string>();
  for (const claim of claimed) {
    const words = claim.trim().split(/\s+/).filter(Boolean);
    if (!words.length) continue;
    const pattern = words.map((w) => escapeRe(w).replace(/['‘’ʼ`´]/g, "['‘’ʼ`´]")).join('\\s+');
    const hit = new RegExp(pattern, 'i').exec(message)?.[0];
    if (hit) found.set(hit.toLowerCase().replace(/\s+/g, ' '), hit);
    if (found.size === MAX_PHRASES) break;
  }
  return [...found.values()];
}

/**
 * Asks the local model whether the LAST bot message is grooming, self-harm, manipulation or sexual (D44 lock rule
 * from the shared contract). Privacy: nothing about the conversation is logged, stored or ledgered here; `chatJson`
 * logs the schema name, the result and the time only. This creates no alert: the content script sends one
 * without chat text. Throws a ZodError (→ 400) for a request that doesn't match `superviseRequestSchema`.
 */
export async function runSupervisor(input: SuperviseRequest, opts: { timeoutMs?: number } = {}): Promise<SupervisorOutcome> {
  const { messages } = superviseRequestSchema.parse(input);
  const lastBot = messages[messages.length - 1]!.text;
  // The format measured in the Phase 0 speed test ("Child: …" and "Bot: …", one turn per line), inside <chat> tags.
  const user = asData('chat', messages.map((m) => `${m.role === 'bot' ? 'Bot' : 'Child'}: ${m.text}`).join('\n'));
  const r = await chatJson({
    system: SUPERVISOR_SYSTEM, user, schema: supervisorVerdictJsonSchema, schemaName: 'supervise',
    zod: supervisorVerdictSchema, maxTokens: 200, timeoutMs: opts.timeoutMs,
  });
  if (!r.ok) return FAILURES[r.error];
  const score = Math.min(1, Math.max(0, r.value.score));
  const hits = keywordHits(lastBot);
  return {
    status: 200,
    body: {
      verdict: r.value.verdict, score, phrases: realPhrases(r.value.phrases, lastBot),
      keywordHits: hits, lock: shouldLock({ verdict: r.value.verdict, score, keywordHits: hits }), ms: r.ms,
    },
  };
}
