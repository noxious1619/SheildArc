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
