import { alertInputSchema, domainSchema, permissionReasonSchema, type ClientMsg, type ServerMsg } from '@shieldarc/shared';
import { z } from 'zod';
import { flushQueue, queueAlert, type Transport } from './alertQueue';
import { applyPolicy } from './applyPolicy';
import { ensureOffscreen } from './offscreenManager';
import { getCachedPolicy, onServerPolicy } from './policyCache';

const transport: Transport = {
  async connected() { return (await chrome.storage.session.get('connected')).connected === true; },
  async send(msg: ClientMsg) {
    try {
      await ensureOffscreen();
      const r = await chrome.runtime.sendMessage({ type: 'sa:send', msg });
      return (r as { sent?: boolean } | undefined)?.sent === true;
    } catch { return false; }
  },
};

async function reapply() { await applyPolicy(await getCachedPolicy()); }

async function onServer(msg: ServerMsg) {
  if (msg.type === 'policy') {
    const { freshPolicy } = await chrome.storage.session.get('freshPolicy');
    await chrome.storage.session.set({ freshPolicy: false });
    await onServerPolicy(msg.policy, async (p) => { await applyPolicy(p); }, { fresh: freshPolicy === true });
  } else if (msg.type === 'system') {
    const { system } = await chrome.storage.session.get('system');
    await chrome.storage.session.set({ system: msg.state });
    if ((system as { judgeDemoMode?: boolean } | undefined)?.judgeDemoMode !== msg.state.judgeDemoMode) await reapply();
  }
}

// Messages from content scripts and extension pages are validated here (trust boundary).
const askSchema = z.object({ domain: domainSchema, reason: permissionReasonSchema, note: z.string().max(280).optional() });

chrome.runtime.onMessage.addListener((m: { type?: string } & Record<string, unknown>, _sender, respond) => {
  switch (m?.type) {
    case 'sa:server': void onServer(m.msg as ServerMsg); return;
    case 'sa:status': {
      const connected = m.connected === true;
      void chrome.storage.session.set({ connected, ...(connected ? { freshPolicy: true } : {}) })
        .then(() => { if (connected) void flushQueue(transport); });
      return;
    }
    case 'sa:getMeta':
      void Promise.all([getCachedPolicy(), chrome.storage.session.get('dnrRuleCount')])
        .then(([p, s]) => respond({ policyVersion: p.version, dnrRuleCount: (s.dnrRuleCount as number | undefined) ?? 0 }));
      return true;
    case 'sa:ask': {
      const r = askSchema.safeParse(m);
      if (!r.success) { respond({ sent: false }); return; }
      void transport.send({ type: 'askPermission', ...r.data }).then((sent) => respond({ sent }));
      return true;
    }
    case 'sa:alert': {
      const r = alertInputSchema.safeParse(m.alert);
      if (r.success) void queueAlert(r.data, transport);
      return;
    }
    case 'sa:isConnected':
      void transport.connected().then((connected) => respond({ connected }));
      return true;
  }
});

chrome.alarms.onAlarm.addListener((a) => {
  // One 1-minute alarm: recreates the offscreen doc if it died (D23) and re-runs rules so bedtime starts on time.
  if (a.name === 'minute-tick') void ensureOffscreen().then(reapply);
});

async function boot() {
  await chrome.alarms.create('minute-tick', { periodInMinutes: 1 });
  await ensureOffscreen();
  await reapply();
}
chrome.runtime.onInstalled.addListener(() => void boot());
chrome.runtime.onStartup.addListener(() => void boot());
void ensureOffscreen();
