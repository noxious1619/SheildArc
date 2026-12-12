import { createHash } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { beforeEach, expect, test } from 'vitest';
import { GENESIS_PREV_HASH, canonicalJson } from '../src/canonical';
import { openDb } from '../src/db';
import { appendLedger, exportLedger, verifyLedger } from '../src/ledger';
import { seed } from '../src/seed';

let db: DatabaseSync;
beforeEach(() => {
  db = openDb(':memory:');
  seed(db, { pin: '1234' });
});

const three = () => {
  appendLedger(db, { kind: 'policy', summary: 'Preset changed to Teen' });
  appendLedger(db, { kind: 'pin', summary: 'Failed PIN attempt', data: { attemptsLeft: 2 } });
  appendLedger(db, { kind: 'tamper', summary: 'Browser policy removed', data: null });
};

test('seed leaves a genesis entry whose prevHash is 64 zeros', () => {
  const [g, ...rest] = exportLedger(db);
  expect(rest).toHaveLength(0);
  expect(g!.seq).toBe(1);
  expect(g!.prevHash).toBe(GENESIS_PREV_HASH);
  expect(g!.summary).toBe('System initialised');
  expect(verifyLedger(db)).toEqual({ ok: true, count: 1 });
});

test('chain verifies after 3 appends', () => {
  three();
  expect(verifyLedger(db)).toEqual({ ok: true, count: 4 });
});

test('each entry links to the one before it, and seq increments', () => {
  three();
  const all = exportLedger(db);
  expect(all.map((e) => e.seq)).toEqual([1, 2, 3, 4]);
  for (let i = 1; i < all.length; i++) expect(all[i]!.prevHash).toBe(all[i - 1]!.hash);
});

test('editing a row breaks the chain at that seq', () => {
  three();
  db.prepare("UPDATE ledger SET summary = 'edited' WHERE seq = 2").run();
  expect(verifyLedger(db)).toEqual({ ok: false, brokenAt: 2 });
});

test('editing the data column breaks the chain', () => {
  three();
  db.prepare(`UPDATE ledger SET data = '{"attemptsLeft":3}' WHERE seq = 3`).run();
  expect(verifyLedger(db)).toEqual({ ok: false, brokenAt: 3 });
});

test('deleting an entry breaks the chain at the gap', () => {
  three();
  db.prepare('DELETE FROM ledger WHERE seq = 3').run();
  expect(verifyLedger(db)).toEqual({ ok: false, brokenAt: 4 });
});

test('rewriting a row and its own hash still breaks the chain at the next entry', () => {
  three();
  // The strongest attack available to someone holding the db file: forge the row *and* its hash.
  // The chain still catches it, because entry 3's prevHash was computed from the original hash.
  const row = db.prepare('SELECT at, kind, data, prev_hash FROM ledger WHERE seq = 2')
    .get() as { at: string; kind: string; data: string | null; prev_hash: string };
  const data = row.data === null ? null : JSON.parse(row.data);
  const forged = createHash('sha256')
    .update([row.prev_hash, '2', row.at, row.kind, 'edited', canonicalJson(data)].join('|'))
    .digest('hex');
  db.prepare('UPDATE ledger SET summary = ?, hash = ? WHERE seq = 2').run('edited', forged);
  expect(verifyLedger(db)).toEqual({ ok: false, brokenAt: 3 });
});

test('exportLedger returns entries oldest first with data round-tripped', () => {
  three();
  const all = exportLedger(db);
  expect(all[1]!.data).toBeUndefined();
  expect(all[2]!.data).toEqual({ attemptsLeft: 2 });
  expect(all[3]!.data).toBeNull();
  expect(all[1]!.hash).toMatch(/^[0-9a-f]{64}$/);
  expect(Date.parse(all[1]!.at)).not.toBeNaN();
});

test('appendLedger returns exactly the entry it stored', () => {
  const e = appendLedger(db, { kind: 'system', summary: 'Demo reset' });
  expect(e).toEqual(exportLedger(db).at(-1));
  expect(e.seq).toBe(2);
});

test('the hash covers every field, so two entries with the same summary differ', () => {
  const a = appendLedger(db, { kind: 'system', summary: 'same', data: { n: 1 } });
  const b = appendLedger(db, { kind: 'system', summary: 'same', data: { n: 1 } });
  expect(a.hash).not.toBe(b.hash);
  expect(verifyLedger(db)).toEqual({ ok: true, count: 3 });
});

test('canonicalJson sorts keys recursively, so key order cannot change a hash', () => {
  expect(canonicalJson({ b: 1, a: { d: 2, c: [3, { f: 4, e: 5 }] } }))
    .toBe('{"a":{"c":[3,{"e":5,"f":4}],"d":2},"b":1}');
  expect(canonicalJson(undefined)).toBe('null');
});
