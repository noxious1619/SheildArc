import { beforeEach, expect, test, vi } from 'vitest';
import { PRESETS, type AlertInput, type PolicyConfig } from '@shieldarc/shared';
import { installChrome } from './chromeMock';
import { getCachedPolicy, onServerPolicy } from '../src/sw/policyCache';
import { flushQueue, queueAlert, QUEUE_CAP, type Transport } from '../src/sw/alertQueue';

beforeEach(installChrome);
const pol = (version: number, extra: Partial<PolicyConfig> = {}): PolicyConfig =>
  ({ ...structuredClone(PRESETS.teen), version, updatedAt: 't', ...extra }) as PolicyConfig;

test('no cache → kid preset enforced', async () => {
  const p = await getCachedPolicy();
  expect(p.preset).toBe('kid');
  expect(p.version).toBe(0);
  expect(p.blockedDomains.map((d) => d.domain)).toContain('tiktok.com');
});

test('older server version ignored within a connection', async () => {
  const apply = vi.fn(async () => {});
  expect(await onServerPolicy(pol(5), apply, { fresh: true })).toBe(true);
  expect(await onServerPolicy(pol(4), apply, { fresh: false })).toBe(false);
  expect((await getCachedPolicy()).version).toBe(5);
  expect(apply).toHaveBeenCalledTimes(1);
});

test('first policy after a reconnect wins even if older (backend DB was reset)', async () => {
  const apply = vi.fn(async () => {});
  await onServerPolicy(pol(50), apply, { fresh: true });
  expect(await onServerPolicy(pol(1), apply, { fresh: true })).toBe(true);
  expect((await getCachedPolicy()).version).toBe(1);
});

test('corrupt cache falls back to kid', async () => {
  await chrome.storage.local.set({ policy: { version: 3, nope: true } });
  expect((await getCachedPolicy()).preset).toBe('kid');
});

const alert = (title: string, severity: AlertInput['severity'] = 'high'): AlertInput =>
  ({ severity, source: 'blur', title, detail: '' });

function transport(online: boolean) {
  const sent: string[] = [];
  const t: Transport & { online: boolean } = {
    online,
    async connected() { return t.online; },
    async send(m) { if (!t.online) return false; if (m.type === 'alert') sent.push(m.alert.title); return true; },
  };
  return { t, sent };
}

test('alerts queue while offline and flush in order on reconnect', async () => {
  const { t, sent } = transport(false);
  await queueAlert(alert('a'), t);
  await queueAlert(alert('b'), t);
  expect(sent).toEqual([]);
  t.online = true;
  await flushQueue(t);
  expect(sent).toEqual(['a', 'b']);
  expect((await chrome.storage.local.get('alertQueue')).alertQueue).toEqual([]);
});

test('online alerts go straight out', async () => {
  const { t, sent } = transport(true);
  await queueAlert(alert('now'), t);
  expect(sent).toEqual(['now']);
});

test('queue cap keeps critical alerts, dropping the oldest info first', async () => {
  const { t } = transport(false);
  await queueAlert(alert('crit', 'critical'), t);
  for (let i = 0; i < QUEUE_CAP + 5; i++) await queueAlert(alert('i' + i, 'info'), t);
  const q = (await chrome.storage.local.get('alertQueue')).alertQueue as { alert: AlertInput }[];
  expect(q).toHaveLength(QUEUE_CAP);
  expect(q[0]!.alert.title).toBe('crit');
  expect(q.some((x) => x.alert.title === 'i0')).toBe(false);
  expect(q.at(-1)!.alert.title).toBe('i' + (QUEUE_CAP + 4));
});

test('concurrent flushes send each alert once', async () => {
  const { t, sent } = transport(false);
  await queueAlert(alert('x'), t);
  t.online = true;
  await Promise.all([flushQueue(t), flushQueue(t)]);
  expect(sent).toEqual(['x']);
});

test('an invalid server policy is never stored or applied', async () => {
  const apply = vi.fn(async () => {});
  expect(await onServerPolicy({ version: 99, nope: true } as never, apply, { fresh: true })).toBe(false);
  expect(apply).not.toHaveBeenCalled();
  expect((await getCachedPolicy()).version).toBe(0);
});
