import type { Alert } from '@shieldarc/shared';
import { describe, expect, test } from 'vitest';
import { ALERT_FEED_LABELS, SOURCE_LABELS, filterAlerts, hashLink, ledgerKindLabel, statTiles, verifyText } from '../lib/alertFeed';

const now = new Date(2026, 11, 14, 15, 0);
const at = (h: number, m = 0, d = 14) => new Date(2026, 11, d, h, m).toISOString();
const a = (id: string, severity: Alert['severity'], source: Alert['source'], title: string, when = at(14), detail = '', site?: string): Alert =>
  ({ id, severity, source, title, detail, at: when, ...(site ? { site } : {}) });

const alerts: Alert[] = [
  a('1', 'critical', 'tamper', 'Extension Tampered', at(14, 50), 'Heartbeat stopped while Chrome was running.'),
  a('2', 'high', 'supervisor', 'AI Chatbot Supervisor', at(14, 40), 'Chat input locked', 'companion-ai.localhost'),
  a('3', 'high', 'pin', 'Failed PIN attempt', at(14, 30)),
  a('4', 'info', 'blur', 'Pre-Paint Blur', at(14, 20), 'Masked 2 unsafe images'),
  a('5', 'medium', 'doxxing', 'Pre-Send Anti-Doxxing Guard', at(9, 0, 13)), // yesterday
  a('6', 'info', 'policy', 'Preset switched', at(14, 10)),
];

describe('stat tiles (every number counted from real alerts, today only)', () => {
  test('threats today: protection sources only (not policy, pin or system), today only', () => {
    expect(statTiles(alerts, 0, now).threatsToday).toBe(2); // supervisor + blur; tamper is counted under critical, doxxing was yesterday
  });
  test('critical and high today, split', () => {
    expect(statTiles(alerts, 0, now)).toMatchObject({ critical: 1, high: 2, criticalHigh: 3 });
  });
  test('pending requests is passed through', () => {
    expect(statTiles(alerts, 4, now).pending).toBe(4);
  });
  test('an empty feed is all zeros', () => {
    expect(statTiles([], 0, now)).toEqual({ threatsToday: 0, critical: 0, high: 0, criticalHigh: 0, pending: 0 });
  });
});

describe('filterAlerts', () => {
  test('all, newest first', () => {
    expect(filterAlerts(alerts, {}).map((x) => x.id)).toEqual(['1', '2', '3', '4', '6', '5']);
  });
  test('critical filter shows only critical', () => {
    expect(filterAlerts(alerts, { severity: 'critical' }).map((x) => x.id)).toEqual(['1']);
  });
  test('source filter', () => {
    expect(filterAlerts(alerts, { source: 'supervisor' }).map((x) => x.id)).toEqual(['2']);
  });
  test('search matches title, detail, site and the source label, case-insensitively', () => {
    expect(filterAlerts(alerts, { q: 'HEARTBEAT' }).map((x) => x.id)).toEqual(['1']);
    expect(filterAlerts(alerts, { q: 'companion' }).map((x) => x.id)).toEqual(['2']);
    expect(filterAlerts(alerts, { q: 'image blur' }).map((x) => x.id)).toEqual(['4']);
    expect(filterAlerts(alerts, { q: '   ' })).toHaveLength(6);
  });
  test('filters combine', () => {
    expect(filterAlerts(alerts, { severity: 'high', q: 'pin' }).map((x) => x.id)).toEqual(['3']);
  });
});

describe('labels', () => {
  test('every source has a label', () => {
    for (const s of ['blur', 'meme', 'selfharm', 'lookalike', 'supervisor', 'realitylens', 'doxxing', 'tamper', 'policy', 'permission', 'pin', 'system'] as const) expect(SOURCE_LABELS[s]).toBeTruthy();
  });
  test('wording rules: no VLM/SLM, no bare "0 bytes uploaded"', () => {
    for (const l of [...ALERT_FEED_LABELS, ...Object.values(SOURCE_LABELS)]) {
      expect(l).not.toMatch(/\b(VLM|SLM)\b/);
      expect(l).not.toMatch(/0 bytes uploaded/i);
    }
  });
  test('ledger kinds read as words', () => {
    expect(ledgerKindLabel('preset')).toBe('Preset');
    expect(ledgerKindLabel('rule_bar')).toBe('Rule bar');
  });
});

describe('ledger display', () => {
  test('hash link shows short hashes; genesis reads as genesis', () => {
    expect(hashLink({ hash: 'abcdef0123456789', prevHash: '0'.repeat(64) })).toEqual({ hash: '#abcd…6789', prev: '#genesis' });
    expect(hashLink({ hash: 'abcdef0123456789', prevHash: '1234567890abcdef' })).toEqual({ hash: '#abcd…6789', prev: '#1234…cdef' });
  });
  test('verify text: ✓ N entries or ✗ broken at #seq', () => {
    expect(verifyText({ ok: true, count: 42 })).toBe('✓ Verified · 42 entries');
    expect(verifyText({ ok: false, brokenAt: 7 })).toBe('✗ Chain broken at #7');
    expect(verifyText(null)).toBe('Not checked yet');
  });
});
