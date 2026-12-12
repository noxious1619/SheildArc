import { expect, test } from 'vitest';
import { clientMsgSchema, serverMsgSchema } from '../src/messages';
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
