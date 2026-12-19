import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { createSocket } from '../src/offscreen/socket';

class FakeWS {
  static all: FakeWS[] = [];
  readyState = 0;
  sent: unknown[] = [];
  onopen: (() => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onmessage: ((e: { data: string }) => void) | null = null;
  constructor(public url: string) { FakeWS.all.push(this); }
  send(s: string) { this.sent.push(JSON.parse(s)); }
  close() { this.readyState = 3; this.onclose?.(); }
  open() { this.readyState = 1; this.onopen?.(); }
  drop() { this.readyState = 3; this.onclose?.(); }
}

const meta = { policyVersion: () => 7, dnrRuleCount: () => 3 };
beforeEach(() => { vi.useFakeTimers(); FakeWS.all = []; });
afterEach(() => vi.useRealTimers());

test('sends hello then heartbeat every 10 s, carrying policyVersion and dnrRuleCount', () => {
  createSocket('ws://x', () => {}, () => {}, meta, FakeWS as never);
  const ws = FakeWS.all[0]!;
  ws.open();
  expect(ws.sent[0]).toEqual({ type: 'hello', client: 'extension', policyVersion: 7 });
  // A beat right after hello, so the backend sees the extension online at once after a (re)connect
  expect(ws.sent[1]).toMatchObject({ type: 'heartbeat', policyVersion: 7, dnrRuleCount: 3 });
  vi.advanceTimersByTime(10_000);
  expect(ws.sent[2]).toMatchObject({ type: 'heartbeat', policyVersion: 7, dnrRuleCount: 3 });
  vi.advanceTimersByTime(20_000);
  expect(ws.sent).toHaveLength(5);
});

test('reconnects after close with 1 s, 2 s, 5 s, 5 s backoff', () => {
  const status: boolean[] = [];
  createSocket('ws://x', () => {}, (c) => status.push(c), meta, FakeWS as never);
  for (const [i, wait] of [1000, 2000, 5000, 5000].entries()) {
    FakeWS.all[i]!.drop();
    vi.advanceTimersByTime(wait - 1);
    expect(FakeWS.all).toHaveLength(i + 1);
    vi.advanceTimersByTime(1);
    expect(FakeWS.all).toHaveLength(i + 2);
  }
  FakeWS.all.at(-1)!.open();
  FakeWS.all.at(-1)!.drop();
  vi.advanceTimersByTime(1000); // backoff resets after a successful open
  expect(FakeWS.all).toHaveLength(6); // 1 initial + 4 retries + 1 after reset
  expect(status).toContain(true);
});

test('drops malformed server messages', () => {
  const got: unknown[] = [];
  createSocket('ws://x', (m) => got.push(m), () => {}, meta, FakeWS as never);
  const ws = FakeWS.all[0]!;
  ws.open();
  ws.onmessage!({ data: 'not json' });
  ws.onmessage!({ data: JSON.stringify({ type: 'policy', policy: { nope: 1 } }) });
  ws.onmessage!({ data: JSON.stringify({ type: 'alert', alert: { id: 'a', at: 't', severity: 'info', source: 'system', title: 'hi', detail: '' } }) });
  expect(got).toHaveLength(1);
});

test('send returns false while disconnected and close stops reconnecting', () => {
  const s = createSocket('ws://x', () => {}, () => {}, meta, FakeWS as never);
  expect(s.send({ type: 'hello', client: 'extension', policyVersion: 1 })).toBe(false);
  s.close();
  vi.advanceTimersByTime(60_000);
  expect(FakeWS.all).toHaveLength(1);
});

test('heartbeat() sends one beat now with the current meta (sync time after a policy apply), only while open', () => {
  let v = 7;
  const s = createSocket('ws://x', () => {}, () => {}, { policyVersion: () => v, dnrRuleCount: () => 3 }, FakeWS as never);
  expect(s.heartbeat()).toBe(false);
  const ws = FakeWS.all[0]!;
  ws.open();
  v = 8;
  expect(s.heartbeat()).toBe(true);
  expect(ws.sent.at(-1)).toMatchObject({ type: 'heartbeat', policyVersion: 8, dnrRuleCount: 3 });
});
