import { clonePreset, emptyArcadeSnapshot, type Alert, type PermissionRequest, type PolicyConfig, type SystemState } from '@shieldarc/shared';
import { expect, test } from 'vitest';
import { initialSocketState, socketReducer, type SocketAction, type SocketState } from '../lib/socketState';

const policy = (version: number): PolicyConfig => ({ version, updatedAt: '2026-12-16T00:00:00.000Z', ...clonePreset('kid') });
const system: SystemState = { judgeDemoMode: false, devMode: false, gracefulPauseUntil: null, extensionOnline: true, aiEngineOnline: true, policyLocked: false, egressCount: 0 };
const alert = (id: string, at = '2026-12-16T00:00:00.000Z'): Alert => ({ id, at, severity: 'info', source: 'system', title: `a${id}`, detail: '' });
const request = (id: string, status: PermissionRequest['status'] = 'pending'): PermissionRequest => ({ id, at: '2026-12-16T00:00:00.000Z', domain: 'instagram.com', reason: 'homework', status });
const msg = (raw: unknown): SocketAction => ({ type: 'message', raw });
const run = (state: SocketState, ...actions: SocketAction[]) => actions.reduce(socketReducer, state);

test('policy and system messages set the state; connected/disconnected flip the flag and keep the data', () => {
  let s = run(initialSocketState, { type: 'connected' }, msg({ type: 'policy', policy: policy(2) }), msg({ type: 'system', state: system }));
  expect(s).toMatchObject({ connected: true, policy: { version: 2 }, state: { extensionOnline: true } });
  s = run(s, { type: 'disconnected' });
  expect(s.connected).toBe(false);
  expect(s.policy?.version).toBe(2);
});

test('an invalid message is ignored: the state is the very same object', () => {
  for (const raw of ['nope', null, {}, { type: 'policy' }, { type: 'alert', alert: { id: 1 } }, { type: 'unknown' }]) {
    expect(socketReducer(initialSocketState, msg(raw))).toBe(initialSocketState);
  }
});

test('alerts are prepended, deduped by id, and capped at 200', () => {
  let s = run(initialSocketState, msg({ type: 'alert', alert: alert('1') }), msg({ type: 'alert', alert: alert('2') }), msg({ type: 'alert', alert: alert('2') }));
  expect(s.alerts.map((a) => a.id)).toEqual(['2', '1']);
  for (let i = 3; i < 260; i++) s = socketReducer(s, msg({ type: 'alert', alert: alert(String(i)) }));
  expect(s.alerts).toHaveLength(200);
  expect(s.alerts[0]!.id).toBe('259');
});

test('permissionRequest adds a pending request; permissionDecision removes it', () => {
  let s = run(initialSocketState, msg({ type: 'permissionRequest', request: request('r1') }), msg({ type: 'permissionRequest', request: request('r2') }));
  expect(s.requests.map((r) => r.id)).toEqual(['r1', 'r2']);
  s = socketReducer(s, msg({ type: 'permissionDecision', id: 'r1', approved: true, extraMin: 10, domain: 'instagram.com' }));
  expect(s.requests.map((r) => r.id)).toEqual(['r2']);
});

test('demoReset clears alerts and requests but keeps the connection and what follows replaces the rest', () => {
  let s = run(initialSocketState, { type: 'connected' }, msg({ type: 'policy', policy: policy(5) }), msg({ type: 'alert', alert: alert('1') }), msg({ type: 'permissionRequest', request: request('r1') }));
  s = socketReducer(s, msg({ type: 'demoReset', at: '2026-12-16T00:01:00.000Z' }));
  expect(s).toMatchObject({ alerts: [], requests: [], connected: true });
  s = socketReducer(s, msg({ type: 'policy', policy: policy(6) }));
  expect(s.policy?.version).toBe(6);
});

test('loading the lists over REST merges with what arrived live, newest first, no duplicates', () => {
  let s = run(initialSocketState, msg({ type: 'alert', alert: alert('live', '2026-12-16T00:00:30.000Z') }));
  s = socketReducer(s, { type: 'loaded', alerts: [alert('live', '2026-12-16T00:00:30.000Z'), alert('old', '2026-12-16T00:00:10.000Z')], requests: [request('r1')] });
  expect(s.alerts.map((a) => a.id)).toEqual(['live', 'old']);
  expect(s.requests.map((r) => r.id)).toEqual(['r1']);
});

test('an arcade message stores the profile', () => {
  const profile = { shieldCoins: 5, safetyLiteracyScore: 40, currentStreak: 1, unlockedVehicles: ['a'], equippedVehicle: 'a', badges: [], updatedAt: '2026-12-16T00:00:00.000Z' };
  expect(socketReducer(initialSocketState, msg({ type: 'arcade', profile })).arcade).toEqual(profile);
});

test('arcade with trustTrap sets both; without keeps the old trustTrap; arcadeLoaded sets both', () => {
  const snap = emptyArcadeSnapshot('2026-12-20T00:00:00.000Z');
  const tt = { ...snap.trustTrap, trustStreak: 3 };
  let s = socketReducer(initialSocketState, msg({ type: 'arcade', profile: snap.profile, trustTrap: tt }));
  expect(s.arcade).toEqual(snap.profile);
  expect(s.trustTrap).toEqual(tt);
  s = socketReducer(s, msg({ type: 'arcade', profile: { ...snap.profile, shieldCoins: 9 } }));
  expect(s.arcade?.shieldCoins).toBe(9);
  expect(s.trustTrap).toEqual(tt);
  const loaded = socketReducer(initialSocketState, { type: 'arcadeLoaded', snapshot: snap });
  expect(loaded).toMatchObject({ arcade: snap.profile, trustTrap: snap.trustTrap });
});
