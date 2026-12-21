import type { DatabaseSync } from 'node:sqlite';
import { beforeEach, expect, test } from 'vitest';
import { openDb, tx } from '../src/db';

let db: DatabaseSync;
const count = () => (db.prepare('SELECT count(*) AS n FROM kv').get() as { n: number }).n;
const put = (k: string) => db.prepare('INSERT INTO kv (key, value) VALUES (?, ?)').run(k, 'x');

beforeEach(() => { db = openDb(':memory:'); });

test('a committed transaction keeps its writes', () => {
  tx(db, () => { put('a'); put('b'); });
  expect(count()).toBe(2);
});

test('a failed transaction keeps none of them', () => {
  expect(() => tx(db, () => { put('a'); throw new Error('boom'); })).toThrow('boom');
  expect(count()).toBe(0);
});

test('nested transactions commit together', () => {
  tx(db, () => { put('outer'); tx(db, () => put('inner')); });
  expect(count()).toBe(2);
});

test('an inner failure rolls back only the inner writes, and the outer can carry on', () => {
  tx(db, () => {
    put('outer');
    expect(() => tx(db, () => { put('inner'); throw new Error('inner boom'); })).toThrow('inner boom');
    put('after');
  });
  expect(db.prepare('SELECT key FROM kv ORDER BY key').all().map((r) => (r as { key: string }).key)).toEqual(['after', 'outer']);
});

test('an outer failure discards committed inner writes too', () => {
  expect(() => tx(db, () => { tx(db, () => put('inner')); throw new Error('outer boom'); })).toThrow('outer boom');
  expect(count()).toBe(0);
});

test('the nesting depth resets, so a later transaction still works', () => {
  expect(() => tx(db, () => { throw new Error('x'); })).toThrow();
  tx(db, () => put('later'));
  expect(count()).toBe(1);
});

test('opening the same file twice keeps arcade rows (idempotent schema)', async () => {
  const { mkdtempSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const dir = mkdtempSync(join(tmpdir(), 'sa-db-'));
  const file = join(dir, 'arcade.db');
  const a = openDb(file);
  a.prepare("INSERT INTO arcade_game_state (game_id, state, updated_at) VALUES ('trust-trap', '{}', 'x')").run();
  a.close();
  const b = openDb(file);
  expect((b.prepare('SELECT count(*) AS n FROM arcade_game_state').get() as { n: number }).n).toBe(1);
  b.close();
  rmSync(dir, { recursive: true, force: true });
});
