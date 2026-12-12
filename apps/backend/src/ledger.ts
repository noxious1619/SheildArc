import type { DatabaseSync } from 'node:sqlite';
import { GENESIS_PREV_HASH, canonicalJson, ledgerHash } from './canonical';
import { tx } from './db';

export interface LedgerEntry {
  seq: number;
  at: string;
  kind: string;
  summary: string;
  data?: unknown;
  prevHash: string;
  hash: string;
}

interface Row { seq: number; at: string; kind: string; summary: string; data: string | null; prev_hash: string; hash: string }

/** `data` is stored as canonical JSON, so what comes back out hashes to the same value it went in with. */
const toEntry = (r: Row): LedgerEntry => ({
  seq: r.seq, at: r.at, kind: r.kind, summary: r.summary,
  ...(r.data === null ? {} : { data: JSON.parse(r.data) as unknown }),
  prevHash: r.prev_hash, hash: r.hash,
});

const rows = (db: DatabaseSync): Row[] => db.prepare('SELECT * FROM ledger ORDER BY seq').all() as unknown as Row[];

/**
 * Appends one entry, chained to the previous `hash`. Runs in a transaction, so two concurrent
 * appends can never read the same tip and fork the chain.
 */
export function appendLedger(db: DatabaseSync, entry: { kind: string; summary: string; data?: unknown }): LedgerEntry {
  const hasData = entry.data !== undefined;
  return tx(db, () => {
    const tip = db.prepare('SELECT seq, hash FROM ledger ORDER BY seq DESC LIMIT 1').get() as { seq: number; hash: string } | undefined;
    const e: LedgerEntry = {
      seq: (tip?.seq ?? 0) + 1,
      at: new Date().toISOString(),
      kind: entry.kind,
      summary: entry.summary,
      ...(hasData ? { data: entry.data } : {}),
      prevHash: tip?.hash ?? GENESIS_PREV_HASH,
      hash: '',
    };
    e.hash = ledgerHash(e);
    db.prepare('INSERT INTO ledger (seq, at, kind, summary, data, prev_hash, hash) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(e.seq, e.at, e.kind, e.summary, hasData ? canonicalJson(entry.data) : null, e.prevHash, e.hash);
    return e;
  });
}

/**
 * Recomputes every hash and checks every link. `brokenAt` is the first entry that doesn't add up —
 * which, for a row whose own hash was forged too, is the entry *after* it, because that one's
 * `prevHash` still points at the original.
 */
export function verifyLedger(db: DatabaseSync): { ok: true; count: number } | { ok: false; brokenAt: number } {
  let prevHash = GENESIS_PREV_HASH;
  let expectedSeq = 1;
  const all = rows(db);
  for (const r of all) {
    const e = toEntry(r);
    if (e.seq !== expectedSeq || e.prevHash !== prevHash || ledgerHash(e) !== e.hash) return { ok: false, brokenAt: e.seq };
    prevHash = e.hash;
    expectedSeq++;
  }
  return { ok: true, count: all.length };
}

/** The whole chain, oldest first: what the dashboard's "Export JSON" button hands over. */
export function exportLedger(db: DatabaseSync): LedgerEntry[] {
  return rows(db).map(toEntry);
}
