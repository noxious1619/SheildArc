import { createHash } from 'node:crypto';

/** JSON with every object's keys sorted recursively, so the same data always hashes the same. */
export function canonicalJson(v: unknown): string {
  if (v === null || typeof v !== 'object') return JSON.stringify(v) ?? 'null';
  if (Array.isArray(v)) return `[${v.map(canonicalJson).join(',')}]`;
  const o = v as Record<string, unknown>;
  return `{${Object.keys(o).sort().map((k) => `${JSON.stringify(k)}:${canonicalJson(o[k])}`).join(',')}}`;
}

/** The genesis entry's `prevHash` (Task 1.3). */
export const GENESIS_PREV_HASH = '0'.repeat(64);

export interface LedgerHashInput { prevHash: string; seq: number; at: string; kind: string; summary: string; data?: unknown }

/** The ledger chain hash defined in Task 1.3. Used by `seed` for the genesis entry and by `appendLedger` (1.3). */
export function ledgerHash(e: LedgerHashInput): string {
  const parts = [e.prevHash, String(e.seq), e.at, e.kind, e.summary, canonicalJson(e.data ?? null)];
  return createHash('sha256').update(parts.join('|')).digest('hex');
}
