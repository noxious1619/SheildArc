import { actionsToPatch, ruleActionsJsonSchema, ruleActionsSchema, type RuleBarResult } from '@shieldarc/shared';
import type { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import { chatJson } from '../llm/client';
import { RULE_BAR_SYSTEM } from '../llm/prompts';
import { getPolicy } from '../policyStore';

export const ruleBarBodySchema = z.object({ text: z.string().trim().min(1).max(500) });

export type RuleBarOutcome =
  | { status: 200; body: RuleBarResult & { ms: number } }
  | { status: 502 | 503 | 504; body: { error: 'Local AI Engine Offline' | 'timeout' | 'invalid' } };

const FAILURES = {
  offline: { status: 503, body: { error: 'Local AI Engine Offline' } },
  timeout: { status: 504, body: { error: 'timeout' } },
  invalid: { status: 502, body: { error: 'invalid' } },
} as const;

/**
 * D42: the model returns actions, `actionsToPatch` builds the patch. This only reads the policy: it
 * never writes it, the parent applies the patch through PATCH /api/policy. Neither the parent's text
 * nor the model's answer is logged (`chatJson` logs the schema name, the result and the time only).
 * Throws a ZodError (→ 400) for text that isn't 1–500 characters.
 */
export async function runRuleBar(db: DatabaseSync, input: string, opts: { timeoutMs?: number } = {}): Promise<RuleBarOutcome> {
  const { text } = ruleBarBodySchema.parse({ text: input });
  const r = await chatJson({
    system: RULE_BAR_SYSTEM, user: text, schema: ruleActionsJsonSchema, schemaName: 'actions', zod: ruleActionsSchema, timeoutMs: opts.timeoutMs,
  });
  if (!r.ok) return FAILURES[r.error];
  return { status: 200, body: { ...actionsToPatch(getPolicy(db), r.value.actions, text), ms: r.ms } };
}
