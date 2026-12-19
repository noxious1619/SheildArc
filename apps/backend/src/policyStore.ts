import {
  clonePreset, grantSchema, policyConfigSchema, policyPatchSchema,
  type Grant, type PolicyConfig, type PolicyPatch, type PresetId,
} from '@shieldarc/shared';
import type { DatabaseSync } from 'node:sqlite';
import { tx } from './db';
import { appendLedger } from './ledger';

const KEY = 'policy';

/** The stored policy, re-validated on the way out (so a hand-edited db can't feed the extension junk). */
export function getPolicy(db: DatabaseSync): PolicyConfig {
  const row = db.prepare('SELECT value FROM kv WHERE key = ?').get(KEY) as { value: string } | undefined;
  if (!row) throw new Error('no policy stored: run seed() first');
  return policyConfigSchema.parse(JSON.parse(row.value));
}

/** Validates, stores and returns the policy. Parsing also normalizes every domain. */
export function writePolicy(db: DatabaseSync, p: PolicyConfig): PolicyConfig {
  const valid = policyConfigSchema.parse(p);
  db.prepare('INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
    .run(KEY, JSON.stringify(valid));
  return valid;
}

/** Versions only ever go up, so the extension can ignore a stale broadcast (and a demo reset can't move them back). */
const next = (cur: PolicyConfig) => ({ version: cur.version + 1, updatedAt: new Date().toISOString() });

/** Replaces the whole policy with a preset. Always a fresh clone: `PRESETS` is frozen and must never be mutated. */
export function applyPreset(db: DatabaseSync, id: PresetId): PolicyConfig {
  return tx(db, () => {
    const cur = getPolicy(db);
    const written = writePolicy(db, { ...clonePreset(id), ...next(cur) });
    appendLedger(db, { kind: 'policy', summary: `Preset set to ${id[0]!.toUpperCase()}${id.slice(1)}`, data: { version: written.version, preset: id } });
    return written;
  });
}

/**
 * Merges a partial patch over the live policy and validates the result, so a bad patch changes nothing.
 * `enableArcade` is dropped: the plan's `PolicyPatch` omits it, and the arcade is a build-time flag (D8),
 * not something the Rule Bar or a dashboard toggle may switch on.
 */
export function applyPatch(db: DatabaseSync, patch: PolicyPatch): PolicyConfig {
  return tx(db, () => {
    const cur = getPolicy(db);
    const { enableArcade: _ignored, ...p } = policyPatchSchema.parse(patch);
    const keys = Object.keys(p);
    // Nothing to change (an empty body, or only unknown/ignored fields): no version bump, no ledger entry, so the
    // extension doesn't re-apply and the tamper ledger stays meaningful. The route answers 400 before this.
    if (!keys.length) return cur;
    const written = writePolicy(db, { ...cur, ...p, ...next(cur) });
    appendLedger(db, { kind: 'policy', summary: `Policy updated: ${keys.join(', ')}`, data: { version: written.version, keys } });
    return written;
  });
}

/** Stores one grant and ledgers it (`audit`) in the same transaction. On a timed domain the day's grants add up; on a hard block each lifts it until its `expiresAt`. */
export function addGrant(db: DatabaseSync, g: Grant, audit?: { summary: string; data?: unknown }): PolicyConfig {
  return tx(db, () => {
    const cur = getPolicy(db);
    const grant = grantSchema.parse(g);
    const written = writePolicy(db, { ...cur, grants: [...cur.grants, grant], ...next(cur) });
    appendLedger(db, audit ? { kind: 'policy', ...audit } : { kind: 'policy', summary: `Added ${grant.extraMin} min for ${grant.domain}`, data: { domain: grant.domain, extraMin: grant.extraMin } });
    return written;
  });
}
