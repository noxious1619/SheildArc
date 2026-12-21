import { expect, test } from 'vitest';
import { clientMsgSchema, serverMsgSchema, systemStateSchema } from '../src/messages';
import { PRESETS } from '../src/policy';

test('valid client messages parse', () => {
  expect(clientMsgSchema.safeParse({ type: 'hello', client: 'extension', policyVersion: 3 }).success).toBe(true);
  expect(clientMsgSchema.safeParse({ type: 'heartbeat', at: '2026-12-13T10:00:00Z', policyVersion: 3, dnrRuleCount: 4 }).success).toBe(true);
  expect(clientMsgSchema.safeParse({ type: 'askPermission', domain: 'instagram.com', reason: 'arcade' }).success).toBe(true);
});

test('unknown or malformed messages are rejected', () => {
  expect(clientMsgSchema.safeParse({ type: 'nope' }).success).toBe(false);
  expect(clientMsgSchema.safeParse({ type: 'askPermission', domain: 'instagram.com', reason: 'because' }).success).toBe(false);
  expect(clientMsgSchema.safeParse({ type: 'alert', alert: { severity: 'huge', source: 'blur', title: 't', detail: 'd' } }).success).toBe(false);
});

test('server policy message carries a full policy', () => {
  expect(serverMsgSchema.safeParse({ type: 'policy', policy: { ...PRESETS.kid, version: 1, updatedAt: 'x' } }).success).toBe(true);
});

test('domains in messages are normalized so usage counts against the right timer', () => {
  const m = clientMsgSchema.parse({ type: 'usage', domain: 'https://www.Instagram.com/reels', dateKey: '2026-12-13', seconds: 5 });
  expect(m.type === 'usage' && m.domain).toBe('instagram.com');
  const a = clientMsgSchema.parse({ type: 'askPermission', domain: 'WWW.instagram.com', reason: 'homework' });
  expect(a.type === 'askPermission' && a.domain).toBe('instagram.com');
});

test('usage dateKey must be YYYY-MM-DD and domain must be a domain', () => {
  expect(clientMsgSchema.safeParse({ type: 'usage', domain: 'instagram.com', dateKey: '13/12/2026', seconds: 5 }).success).toBe(false);
  expect(clientMsgSchema.safeParse({ type: 'usage', domain: 'not a domain', dateKey: '2026-12-13', seconds: 5 }).success).toBe(false);
});

test('permissionDecision extraMin is capped at 0–240', () => {
  const base = { type: 'permissionDecision', id: 'p1', approved: true, domain: 'instagram.com' };
  expect(serverMsgSchema.safeParse({ ...base, extraMin: 10 }).success).toBe(true);
  expect(serverMsgSchema.safeParse({ ...base, extraMin: 0 }).success).toBe(true);
  expect(serverMsgSchema.safeParse({ ...base, extraMin: 241 }).success).toBe(false);
  expect(serverMsgSchema.safeParse({ ...base, extraMin: -5 }).success).toBe(false);
});

test('demoReset is a server message', () => {
  expect(serverMsgSchema.safeParse({ type: 'demoReset', at: '2026-12-17T10:00:00Z' }).success).toBe(true);
});

const baseState = { judgeDemoMode: false, devMode: false, gracefulPauseUntil: null, extensionOnline: true, aiEngineOnline: true, policyLocked: true, egressCount: 0 };

test('SystemState without sync still parses (old clients)', () => {
  expect(systemStateSchema.safeParse(baseState).success).toBe(true);
  expect(serverMsgSchema.safeParse({ type: 'system', state: baseState }).success).toBe(true);
});

test('SystemState with sync parses, and syncMs may be null', () => {
  const sync = { appliedVersion: 7, syncMs: 230, dnrRuleCount: 4, at: '2026-12-15T10:00:00.000Z' };
  expect(systemStateSchema.parse({ ...baseState, sync }).sync).toEqual(sync);
  expect(systemStateSchema.safeParse({ ...baseState, sync: { ...sync, syncMs: null } }).success).toBe(true);
  expect(systemStateSchema.safeParse({ ...baseState, sync: { ...sync, syncMs: 1.5 } }).success).toBe(false);
});

test('arcade message parses with and without trustTrap', async () => {
  const { emptyArcadeSnapshot } = await import('../src/trustTrap');
  const snap = emptyArcadeSnapshot('2026-12-21T10:00:00Z');
  expect(serverMsgSchema.safeParse({ type: 'arcade', profile: snap.profile }).success).toBe(true);
  expect(serverMsgSchema.safeParse({ type: 'arcade', profile: snap.profile, trustTrap: snap.trustTrap }).success).toBe(true);
  expect(serverMsgSchema.safeParse({ type: 'arcade', profile: snap.profile, trustTrap: { nope: 1 } }).success).toBe(false);
});
