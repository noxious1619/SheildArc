import { expect, test } from 'vitest';
import { alertInputSchema, SELF_HARM_ALERT_DETAIL, SELF_HARM_ALERT_TITLE, CHECK_IN_ALERT_DETAIL, CHECK_IN_ALERT_TITLE } from '../src/alerts';

test('self-harm alerts accept only the fixed privacy texts', () => {
  expect(alertInputSchema.safeParse({ severity: 'critical', source: 'selfharm', title: SELF_HARM_ALERT_TITLE, detail: SELF_HARM_ALERT_DETAIL }).success).toBe(true);
  expect(alertInputSchema.safeParse({ severity: 'info', source: 'selfharm', title: CHECK_IN_ALERT_TITLE, detail: CHECK_IN_ALERT_DETAIL }).success).toBe(true);
});

test('self-harm alerts with any other text are rejected (search words must never leak)', () => {
  expect(alertInputSchema.safeParse({ severity: 'critical', source: 'selfharm', title: SELF_HARM_ALERT_TITLE, detail: 'searched: how to …' }).success).toBe(false);
  expect(alertInputSchema.safeParse({ severity: 'critical', source: 'selfharm', title: 'how to …', detail: SELF_HARM_ALERT_DETAIL }).success).toBe(false);
});

test('other sources keep free text', () => {
  expect(alertInputSchema.safeParse({ severity: 'high', source: 'blur', title: 'Image hidden', detail: 'social-feed.localhost · 52 ms' }).success).toBe(true);
});
