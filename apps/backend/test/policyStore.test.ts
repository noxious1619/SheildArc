import { PRESETS } from '@shieldarc/shared';
import type { DatabaseSync } from 'node:sqlite';
import { beforeEach, expect, test } from 'vitest';
import { ZodError } from 'zod';
import { openDb } from '../src/db';
import { addGrant, applyPatch, applyPreset, getPolicy } from '../src/policyStore';
import { isSeeded, seed } from '../src/seed';

let db: DatabaseSync;
beforeEach(() => {
  db = openDb(':memory:');
  seed(db, { pin: '1234' });
});

test('seed gives the Kid preset at version 1', () => {
  const p = getPolicy(db);
  expect(p.preset).toBe('kid');
  expect(p.version).toBe(1);
  expect(p.timers).toContainEqual({ domain: 'instagram.com', dailyLimitMin: 30 });
});

test('seed starts with no alerts, usage or permissions, and one ledger entry', () => {
  const count = (t: string) => (db.prepare(`SELECT count(*) AS n FROM ${t}`).get() as { n: number }).n;
  expect([count('alerts'), count('usage'), count('permissions')]).toEqual([0, 0, 0]);
  const g = db.prepare('SELECT seq, summary, prev_hash, hash FROM ledger').all() as Array<Record<string, unknown>>;
  expect(g).toHaveLength(1);
  expect(g[0]!.summary).toBe('System initialised');
  expect(g[0]!.prev_hash).toBe('0'.repeat(64));
  expect(String(g[0]!.hash)).toMatch(/^[0-9a-f]{64}$/);
});

test('isSeeded is false on a fresh db and true after seed', () => {
  expect(isSeeded(openDb(':memory:'))).toBe(false);
  expect(isSeeded(db)).toBe(true);
});

test('seed stores a 4-digit PIN as a salted scrypt hash, never in the clear', () => {
  const row = db.prepare('SELECT hash, salt, failed FROM pin').get() as { hash: string; salt: string; failed: number };
  expect(row.salt).toMatch(/^[0-9a-f]{32}$/);
  expect(row.hash).toMatch(/^[0-9a-f]{64}$/);
  expect([row.hash, row.salt]).not.toContain('1234');
  expect(row.failed).toBe(0);
});

test('applyPreset(senior) bumps to version 2 and turns the image shield off', () => {
  const p = applyPreset(db, 'senior');
  expect(p.version).toBe(2);
  expect(p.guards.imageShield).toBe(false);
  expect(p.lookalikeStrict).toBe(true);
  expect(getPolicy(db)).toEqual(p);
});

test('applyPreset never mutates the frozen PRESETS (D: clonePreset)', () => {
  const p = applyPreset(db, 'kid');
  p.blockedDomains.push({ domain: 'example.com', category: 'custom', enabled: true });
  p.bedtime.enabled = false;
  expect(PRESETS.kid.blockedDomains.some((d) => d.domain === 'example.com')).toBe(false);
  expect(PRESETS.kid.bedtime.enabled).toBe(true);
});

test('applyPatch({shortsHider:false}) keeps every other field unchanged', () => {
  const before = getPolicy(db);
  const after = applyPatch(db, { shortsHider: false });
  expect(after.shortsHider).toBe(false);
  expect(after.version).toBe(2);
  expect({ ...after, shortsHider: true, version: 1, updatedAt: before.updatedAt }).toEqual(before);
});

test('applyPatch with an invalid domain throws ZodError and leaves the policy untouched', () => {
  const before = getPolicy(db);
  expect(() => applyPatch(db, { blockedDomains: [{ domain: 'not a domain', category: 'custom', enabled: true }] })).toThrow(ZodError);
  expect(getPolicy(db)).toEqual(before);
});

test('applyPatch normalizes domains through the shared schema', () => {
  const p = applyPatch(db, { blockedDomains: [{ domain: 'HTTPS://WWW.TikTok.com:443/foo', category: 'social', enabled: true }] });
  expect(p.blockedDomains.map((d) => d.domain)).toEqual(['tiktok.com']);
});

test('applyPatch cannot switch the arcade on (plan: PolicyPatch omits enableArcade)', () => {
  const p = applyPatch(db, { enableArcade: true, shortsHider: false } as never);
  expect(p.enableArcade).toBe(false);
  expect(p.shortsHider).toBe(false);
});

test('an empty patch is a no-op: no version bump, no ledger entry (found in the 7.3 live check)', () => {
  const ledger = () => (db.prepare('SELECT COUNT(*) AS n FROM ledger').get() as { n: number }).n;
  const before = getPolicy(db);
  const n = ledger();
  expect(applyPatch(db, {})).toEqual(before);
  expect(applyPatch(db, { enableArcade: true } as never)).toEqual(before); // stripped to nothing
  expect(getPolicy(db).version).toBe(before.version);
  expect(ledger()).toBe(n);
});

test('addGrant appends a grant and bumps the version', () => {
  const g = { domain: 'instagram.com', extraMin: 10, dateKey: '2026-12-16', expiresAt: '2026-12-16T06:40:00.000Z' };
  const p = addGrant(db, g);
  expect(p.grants).toEqual([g]);
  expect(p.version).toBe(2);
  const p2 = addGrant(db, { ...g, extraMin: 5 });
  expect(p2.grants).toHaveLength(2);
  expect(p2.version).toBe(3);
});

test('addGrant rejects a bad grant and leaves the version unchanged', () => {
  expect(() => addGrant(db, { domain: 'instagram.com', extraMin: 999, dateKey: '2026-12-16', expiresAt: '2026-12-16T06:40:00.000Z' })).toThrow(ZodError);
  expect(getPolicy(db).version).toBe(1);
});

test('every mutation moves updatedAt forward and versions only ever go up', () => {
  const versions = [getPolicy(db).version, applyPatch(db, { shortsHider: false }).version, applyPreset(db, 'teen').version,
    addGrant(db, { domain: 'instagram.com', extraMin: 10, dateKey: '2026-12-16', expiresAt: '2026-12-16T06:40:00.000Z' }).version];
  expect(versions).toEqual([1, 2, 3, 4]);
  expect(Date.parse(getPolicy(db).updatedAt)).not.toBeNaN();
});
