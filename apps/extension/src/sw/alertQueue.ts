import type { AlertInput, ClientMsg, Severity } from '@shieldarc/shared';

export const QUEUE_CAP = 200;
const DROP_ORDER: Severity[] = ['info', 'medium', 'high', 'critical'];

export interface Transport { connected(): Promise<boolean>; send(m: ClientMsg): Promise<boolean> }
type Queued = { alert: AlertInput; queuedAt: string };

async function readQueue(): Promise<Queued[]> {
  return ((await chrome.storage.local.get('alertQueue')).alertQueue as Queued[] | undefined) ?? [];
}

// Every queue read-modify-write goes through this chain, so concurrent calls can't duplicate or lose alerts.
let chain: Promise<unknown> = Promise.resolve();
const serial = <T>(fn: () => Promise<T>): Promise<T> => {
  const next = chain.then(fn, fn);
  chain = next.catch(() => {});
  return next;
};

/** Sends now if connected, otherwise queues (fail closed: alerts are never lost while the backend is down). */
export function queueAlert(alert: AlertInput, t: Transport): Promise<void> {
  return serial(async () => {
    const q = await readQueue();
    if (q.length === 0 && (await t.connected()) && (await t.send({ type: 'alert', alert }))) return;
    q.push({ alert, queuedAt: new Date().toISOString() });
    while (q.length > QUEUE_CAP) {
      const sev = DROP_ORDER.find((s) => q.some((x) => x.alert.severity === s))!;
      q.splice(q.findIndex((x) => x.alert.severity === sev), 1);
    }
    await chrome.storage.local.set({ alertQueue: q });
  });
}

/** Sends queued alerts in order; stops at the first failure and keeps the rest. */
export function flushQueue(t: Transport): Promise<void> {
  return serial(async () => {
    const q = await readQueue();
    let i = 0;
    while (i < q.length && (await t.send({ type: 'alert', alert: q[i]!.alert, queuedAt: q[i]!.queuedAt }))) i++;
    await chrome.storage.local.set({ alertQueue: q.slice(i) });
  });
}
