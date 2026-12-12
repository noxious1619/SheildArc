import {
  CHECK_IN_ALERT_DETAIL, CHECK_IN_ALERT_TITLE,
  SELF_HARM_ALERT_DETAIL, SELF_HARM_ALERT_TITLE, type AlertInput,
} from '@shieldarc/shared';
import type { DatabaseSync } from 'node:sqlite';
import { beforeEach, expect, test } from 'vitest';
import { addAlert, listAlerts } from '../src/alertsStore';
import { openDb } from '../src/db';
import { exportLedger, verifyLedger } from '../src/ledger';
import { seed } from '../src/seed';

let db: DatabaseSync;
beforeEach(() => {
  db = openDb(':memory:');
  seed(db, { pin: '1234' });
});

const a = (o: Partial<AlertInput> = {}): AlertInput =>
  ({ severity: 'medium', source: 'blur', title: 'Image hidden', detail: 'A photo was blurred', ...o }) as AlertInput;

test('addAlert stores and returns the alert with an id and timestamp', () => {
  const got = addAlert(db, a({ site: 'social-feed.localhost' }));
  expect(got.id).toMatch(/[0-9a-f-]{36}/);
  expect(Date.parse(got.at)).not.toBeNaN();
  expect(got.title).toBe('Image hidden');
  expect(listAlerts(db)).toEqual([got]);
});

test('a selfharm alert with the fixed texts is accepted', () => {
  const got = addAlert(db, a({ severity: 'critical', source: 'selfharm', title: SELF_HARM_ALERT_TITLE, detail: SELF_HARM_ALERT_DETAIL }));
  expect(got.detail).toBe(SELF_HARM_ALERT_DETAIL);
  const checkIn = addAlert(db, a({ severity: 'high', source: 'selfharm', title: CHECK_IN_ALERT_TITLE, detail: CHECK_IN_ALERT_DETAIL }));
  expect(checkIn.title).toBe(CHECK_IN_ALERT_TITLE);
});

test('a selfharm alert with free text is rejected by the shared schema, and stores nothing', () => {
  expect(() => addAlert(db, a({ severity: 'critical', source: 'selfharm', title: SELF_HARM_ALERT_TITLE, detail: 'how to ...' }))).toThrow();
  expect(() => addAlert(db, a({ severity: 'critical', source: 'selfharm', title: 'Searched: how to ...', detail: SELF_HARM_ALERT_DETAIL }))).toThrow();
  expect(listAlerts(db)).toEqual([]);
  expect(exportLedger(db)).toHaveLength(1); // genesis only
});

test('critical and high alerts are ledgered; medium and info are not', () => {
  addAlert(db, a({ severity: 'critical', source: 'blur' }));
  addAlert(db, a({ severity: 'high', source: 'lookalike' }));
  addAlert(db, a({ severity: 'medium', source: 'blur' }));
  addAlert(db, a({ severity: 'info', source: 'blur' }));
  expect(exportLedger(db).filter((e) => e.kind === 'alert')).toHaveLength(2);
});

test('tamper, pin, policy and system alerts are ledgered whatever their severity', () => {
  for (const source of ['tamper', 'pin', 'policy', 'system'] as const) addAlert(db, a({ severity: 'info', source }));
  addAlert(db, a({ severity: 'info', source: 'permission' }));
  const ledgered = exportLedger(db).filter((e) => e.kind === 'alert');
  expect(ledgered).toHaveLength(4);
  expect(ledgered.map((e) => (e.data as { source: string }).source)).toEqual(['tamper', 'pin', 'policy', 'system']);
});

test('a ledgered alert keeps the chain valid and records the alert id', () => {
  const got = addAlert(db, a({ severity: 'critical', source: 'tamper', title: 'Browser policy removed' }));
  const entry = exportLedger(db).at(-1)!;
  expect(entry.summary).toBe('Browser policy removed');
  expect(entry.data).toMatchObject({ alertId: got.id, severity: 'critical', source: 'tamper' });
  expect(verifyLedger(db)).toEqual({ ok: true, count: 2 });
});

test('a ledgered selfharm alert never carries the search words', () => {
  addAlert(db, a({ severity: 'critical', source: 'selfharm', title: SELF_HARM_ALERT_TITLE, detail: SELF_HARM_ALERT_DETAIL }));
  const dump = JSON.stringify(exportLedger(db)) + JSON.stringify(listAlerts(db));
  expect(dump).toContain(SELF_HARM_ALERT_TITLE);
  expect(dump).not.toMatch(/how to|method|hurt/i);
});

test('listAlerts returns newest first', () => {
  const first = addAlert(db, a({ title: 'one' }));
  const second = addAlert(db, a({ title: 'two' }));
  expect(listAlerts(db).map((x) => x.id)).toEqual([second.id, first.id]);
});

test('listAlerts filters by severity, source and free text', () => {
  addAlert(db, a({ severity: 'critical', source: 'lookalike', title: 'Lookalike site', detail: 'paypa1.com imitates paypal' }));
  addAlert(db, a({ severity: 'medium', source: 'blur', title: 'Image hidden', detail: 'nothing to see' }));
  addAlert(db, a({ severity: 'critical', source: 'blur', title: 'Image hidden', detail: 'strict mode', site: 'shop.localhost' }));
  expect(listAlerts(db, { severity: 'critical' })).toHaveLength(2);
  expect(listAlerts(db, { source: 'blur' })).toHaveLength(2);
  expect(listAlerts(db, { severity: 'critical', source: 'blur' })).toHaveLength(1);
  expect(listAlerts(db, { q: 'paypal' }).map((x) => x.title)).toEqual(['Lookalike site']);
  expect(listAlerts(db, { q: 'IMITATES' })).toHaveLength(1); // case-insensitive
  expect(listAlerts(db, { q: 'shop.localhost' }).map((x) => x.detail)).toEqual(['strict mode']); // matches site too
});

test('listAlerts treats LIKE wildcards in the query as literal text', () => {
  addAlert(db, a({ title: 'Image hidden', detail: '100% blurred' }));
  addAlert(db, a({ title: 'Image hidden', detail: 'plain' }));
  expect(listAlerts(db, { q: '%' })).toHaveLength(1);
  expect(listAlerts(db, { q: '100%' })).toHaveLength(1);
  expect(listAlerts(db, { q: '_' })).toHaveLength(0);
});

test('listAlerts honours limit', () => {
  for (let i = 0; i < 5; i++) addAlert(db, a({ title: `n${i}` }));
  expect(listAlerts(db, { limit: 2 })).toHaveLength(2);
  expect(listAlerts(db)).toHaveLength(5);
});

test('an invalid alert is rejected and stores nothing', () => {
  expect(() => addAlert(db, a({ severity: 'urgent' as never }))).toThrow();
  expect(() => addAlert(db, a({ title: '' }))).toThrow();
  expect(listAlerts(db)).toEqual([]);
});
