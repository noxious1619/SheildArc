import { clonePreset } from '@shieldarc/shared';
import type { DatabaseSync } from 'node:sqlite';
import { GENESIS_PREV_HASH, ledgerHash } from './canonical';
import { tx } from './db';
import { hashPin } from './pin';
import { writePolicy } from './policyStore';

/** True once `seed` has run: the backend seeds on startup only when this is false (Task 1.6). */
export function isSeeded(db: DatabaseSync): boolean {
  return db.prepare('SELECT 1 FROM kv WHERE key = ?').get('policy') !== undefined;
}

/**
 * First-run state: the Kid preset at version 1, nothing in the alert, usage or permission tables,
 * and the ledger's genesis entry. The PIN is stored salted and hashed (never in the clear).
 * A demo reset does *not* call this; it re-seeds while keeping the ledger, the PIN and rising
 * policy versions (Task 1.5).
 */
export function seed(db: DatabaseSync, opts: { pin: string }): void {
  const { salt, hash } = hashPin(opts.pin);
  tx(db, () => {
    writePolicy(db, { ...clonePreset('kid'), version: 1, updatedAt: new Date().toISOString() });
    for (const t of ['alerts', 'usage', 'permissions']) db.exec(`DELETE FROM ${t}`);

    const at = new Date().toISOString();
    const entry = { prevHash: GENESIS_PREV_HASH, seq: 1, at, kind: 'system', summary: 'System initialised' };
    db.prepare('INSERT INTO ledger (seq, at, kind, summary, data, prev_hash, hash) VALUES (?, ?, ?, ?, NULL, ?, ?)')
      .run(entry.seq, at, entry.kind, entry.summary, GENESIS_PREV_HASH, ledgerHash(entry));

    db.prepare(`INSERT INTO pin (id, hash, salt, failed, locked_until) VALUES (1, ?, ?, 0, NULL)
      ON CONFLICT(id) DO UPDATE SET hash = excluded.hash, salt = excluded.salt, failed = 0, locked_until = NULL`)
      .run(hash, salt);
  });
}
