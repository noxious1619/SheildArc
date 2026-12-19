import type { DatabaseSync } from 'node:sqlite';
import { beforeEach, expect, test } from 'vitest';
import { openDb } from '../src/db';
import { createRequest, decide, listRequests } from '../src/permissions';
import { getPolicy } from '../src/policyStore';
import { seed } from '../src/seed';

const NOW = new Date(2026, 11, 16, 12, 0).getTime(); // local noon, so dateKey is stable in any timezone
const at = (sec: number) => new Date(NOW + sec * 1000).toISOString();

let db: DatabaseSync;
beforeEach(() => {
  db = openDb(':memory:');
  seed(db, { pin: '1234' });
});

const ask = (now = NOW) => createRequest(db, { domain: 'instagram.com', reason: 'homework' }, now);
const row = (id: string) => db.prepare('SELECT status, decided_at, extra_min FROM permissions WHERE id = ?').get(id);

test('createRequest stores a pending request that listRequests returns', () => {
  const r = createRequest(db, { domain: 'https://www.Instagram.com/reels', reason: 'ten_mins', note: 'please' }, NOW);
  expect(r).toMatchObject({ domain: 'instagram.com', reason: 'ten_mins', note: 'please', status: 'pending', at: at(0) });
  expect(listRequests(db, 'pending')).toEqual([r]);
  expect(listRequests(db, 'approved')).toEqual([]);
});

test('createRequest rejects bad input and stores nothing', () => {
  expect(() => createRequest(db, { domain: 'not a domain', reason: 'homework' })).toThrow();
  expect(() => createRequest(db, { domain: 'instagram.com', reason: 'because' as never })).toThrow();
  expect(() => createRequest(db, { domain: 'instagram.com', reason: 'homework', note: 'x'.repeat(281) })).toThrow();
  expect(listRequests(db)).toEqual([]);
});

test('listRequests is newest first', () => {
  const a = ask(NOW);
  const b = ask(NOW + 1000);
  expect(listRequests(db).map((r) => r.id)).toEqual([b.id, a.id]);
});

test('approve adds a grant for today that expires after 600 s, and bumps the version', () => {
  const r = ask();
  const version = getPolicy(db).version;
  expect(decide(db, r.id, true, 10, { now: NOW }).status).toBe('approved');
  const p = getPolicy(db);
  expect(p.grants).toEqual([{ domain: 'instagram.com', extraMin: 10, dateKey: '2026-12-16', expiresAt: at(600) }]);
  expect(p.version).toBe(version + 1);
  expect(row(r.id)).toEqual({ status: 'approved', decided_at: at(0), extra_min: 10 });
});

test('in Judge Demo Mode the same grant expires after 20 s', () => {
  decide(db, ask().id, true, 10, { now: NOW, judgeDemoMode: true });
  expect(getPolicy(db).grants[0]!.expiresAt).toBe(at(20));
});

test('deny adds no grant', () => {
  const r = ask();
  const before = getPolicy(db);
  expect(decide(db, r.id, false, 10, { now: NOW }).status).toBe('denied');
  expect(getPolicy(db)).toEqual(before);
  expect(row(r.id)).toEqual({ status: 'denied', decided_at: at(0), extra_min: null });
});

test('deciding twice throws, and so does an unknown id', () => {
  const r = ask();
  decide(db, r.id, false, 0, { now: NOW });
  expect(() => decide(db, r.id, true, 10, { now: NOW })).toThrow(/already/);
  expect(() => decide(db, 'nope', true, 10, { now: NOW })).toThrow(/unknown/);
  expect(getPolicy(db).grants).toEqual([]);
});

test('a grant that fails validation leaves the request pending', () => {
  const r = ask();
  for (const bad of [0, 241, 1.5]) expect(() => decide(db, r.id, true, bad, { now: NOW })).toThrow();
  expect(listRequests(db, 'pending').map((x) => x.id)).toEqual([r.id]);
  expect(row(r.id)).toEqual({ status: 'pending', decided_at: null, extra_min: null });
  expect(getPolicy(db).grants).toEqual([]);
});
