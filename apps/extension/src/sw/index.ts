import { alertInputSchema, domainSchema, permissionReasonSchema, serverMsgSchema, type ClientMsg, type ServerMsg } from '@shieldarc/shared';
import { z } from 'zod';
import { flushQueue, queueAlert, type Transport } from './alertQueue';
import { applyPolicy } from './applyPolicy';
import { classifyMsgSchema, forgetTabImages, fromPinPage, guardPinMsgSchema, onClassify, onOpenGuardPin, onOpenPin, onPinOverride, onPinTabChanged, onPinWindowClosed, pinMsgSchema } from './blur';
import { ensureOffscreen } from './offscreenManager';
import { checkIn, fromBreathingPage, onSelfHarm } from './selfHarm';
import { onLookalike } from './lookalike';
import { lockedVerdict, onSupervise, superviseMsgSchema } from './supervisor';
import { captionMsgSchema, doxxAlertSchema, ocrMsgSchema, onCaption, onDoxxAlert, onOcr } from './doxxing';
import { memeMsgSchema, onMeme } from './meme';
import { lensAlertMsgSchema, lensMsgSchema, onLensAlert, onRealityLens } from './realityLens';
import { getCachedPolicy, onServerPolicy } from './policyCache';
import { resetLocal, status, tick, type UsageCtx } from './usage';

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

async function usageCtx(): Promise<UsageCtx> {
  const { system } = await chrome.storage.session.get('system');
  return {
    policy: await getCachedPolicy(),
    judge: (system as { judgeDemoMode?: boolean } | undefined)?.judgeDemoMode === true,
    applyPolicy,
    send: (m) => transport.send(m),
  };
}
const tickSchema = z.object({ host: z.string().max(253), visible: z.boolean() });

async function onServer(msg: ServerMsg) {
  if (msg.type === 'policy') {
    const { freshPolicy } = await chrome.storage.session.get('freshPolicy');
    await chrome.storage.session.set({ freshPolicy: false });
    await onServerPolicy(msg.policy, async (p) => { await applyPolicy(p); }, { fresh: freshPolicy === true });
  } else if (msg.type === 'system') {
    const { system } = await chrome.storage.session.get('system');
    await chrome.storage.session.set({ system: msg.state });
    if ((system as { judgeDemoMode?: boolean } | undefined)?.judgeDemoMode !== msg.state.judgeDemoMode) await reapply();
  } else if (msg.type === 'demoReset') {
    await resetLocal();
    await chrome.storage.session.set({ freshPolicy: true }); // the re-seeded policy that follows is accepted
    await reapply();
  }
}

let serverChain: Promise<void> = Promise.resolve();

// Messages from content scripts and extension pages are validated here (trust boundary).
const askSchema = z.object({ domain: domainSchema, reason: permissionReasonSchema, note: z.string().max(280).optional() });

// Only our offscreen document may speak for the backend (a content script in a hostile page must not).
const fromOffscreen = (s: chrome.runtime.MessageSender) =>
  s.id === chrome.runtime.id && !s.tab && s.url === chrome.runtime.getURL('offscreen.html');

// A page may only report its own host's time (a hostile page can't burn another site's quota),
// and only our block page may ask the parent (no Ask-Permission spam from web pages).
const hostOf = (url?: string) => { try { return new URL(url ?? '').hostname; } catch { return null; } };
const fromBlockPage = (s: chrome.runtime.MessageSender) =>
  s.id === chrome.runtime.id && (s.url ?? '').startsWith(chrome.runtime.getURL('blocked.html'));

chrome.runtime.onMessage.addListener((m: { type?: string } & Record<string, unknown>, sender, respond) => {
  if ((m?.type === 'sa:server' || m?.type === 'sa:status') && !fromOffscreen(sender)) return;
  if (m?.type === 'sa:ask' && !fromBlockPage(sender)) { respond({ sent: false }); return; }
  if (m?.type === 'sa:tick' && hostOf(sender.url) !== m.host) { respond(null); return; }
  // Read-only status: a page may ask about its own host, and our block page about the site it blocks.
  if (m?.type === 'sa:timerStatus' && hostOf(sender.url) !== m.host && !fromBlockPage(sender)) { respond(null); return; }
  switch (m?.type) {
    case 'sa:server': {
      // Server messages are handled strictly in arrival order (demoReset must finish before the policy after it).
      const r = serverMsgSchema.safeParse(m.msg);
      if (!r.success) return;
      const msg: ServerMsg = r.data;
      serverChain = serverChain.then(() => onServer(msg)).catch((e) => console.error('[ShieldArc] server msg failed', e));
      return;
    }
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
    case 'sa:tick': {
      const r = tickSchema.safeParse(m);
      if (!r.success) { respond(null); return; }
      void usageCtx().then((c) => tick(r.data, new Date(), c)).then(respond); // crossing the limit re-applies the policy, which moves open tabs
      return true;
    }
    case 'sa:timerStatus': {
      const r = tickSchema.pick({ host: true }).safeParse(m);
      if (!r.success) { respond(null); return; }
      void usageCtx().then(async (c) => ({ ...(await status(r.data.host, new Date(), c)), judge: c.judge })).then(respond); // judge: seconds count as minutes
      return true;
    }
    case 'sa:meme': {
      const r = memeMsgSchema.safeParse(m);
      if (!r.success || sender.id !== chrome.runtime.id || !sender.tab) { respond(null); return; }
      void onMeme(r.data.url, sender, (a) => queueAlert(a, transport)).then(respond, () => respond(null));
      return true;
    }
    case 'sa:classify': {
      // From blur.js in any page: the URLs are untrusted (validated here, filtered by fetchable()).
      const r = classifyMsgSchema.safeParse(m);
      if (!r.success || sender.id !== chrome.runtime.id || !sender.tab) { respond(null); return; }
      void onClassify(r.data.urls, sender, (a) => queueAlert(a, transport)).then(respond);
      return true;
    }
    case 'sa:pinOverride': {
      const r = pinMsgSchema.safeParse(m);
      if (!r.success || !fromPinPage(sender)) { respond(null); return; }
      void onPinOverride(r.data, sender, (a) => queueAlert(a, transport)).then(respond);
      return true;
    }
    case 'sa:realityLens': {
      const r = lensMsgSchema.safeParse(m);
      if (!r.success || sender.id !== chrome.runtime.id || !sender.tab || sender.frameId !== 0) { respond(null); return; }
      void onRealityLens(r.data.text).then(respond);
      return true;
    }
    case 'sa:lensAlert': {
      const r = lensAlertMsgSchema.safeParse(m);
      if (r.success && sender.id === chrome.runtime.id && sender.tab) onLensAlert(r.data.patterns, sender, (a) => queueAlert(a, transport));
      return;
    }
    case 'sa:ocrImage': {
      const r = ocrMsgSchema.safeParse(m);
      if (!r.success || sender.id !== chrome.runtime.id || !sender.tab) { respond(null); return; }
      void onOcr(r.data.src).then(respond, () => respond(null));
      return true;
    }
    case 'sa:caption': {
      const r = captionMsgSchema.safeParse(m);
      if (!r.success || sender.id !== chrome.runtime.id || !sender.tab) { respond(null); return; }
      void onCaption(r.data.text).then(respond);
      return true;
    }
    case 'sa:doxxAlert': {
      const r = doxxAlertSchema.safeParse(m);
      if (r.success && sender.id === chrome.runtime.id && sender.tab) onDoxxAlert(r.data, sender, (a) => queueAlert(a, transport));
      return;
    }
    case 'sa:supervise': {
      const r = superviseMsgSchema.safeParse(m);
      if (!r.success || sender.id !== chrome.runtime.id || !sender.tab || sender.frameId !== 0) { respond(null); return; }
      void onSupervise(r.data.messages, sender, (a) => queueAlert(a, transport)).then(respond);
      return true;
    }
    case 'sa:supState':
      if (sender.id !== chrome.runtime.id || !sender.tab) { respond(null); return; }
      void lockedVerdict(sender).then((verdict) => respond({ verdict }));
      return true;
    case 'sa:lookalike':
      if (sender.id !== chrome.runtime.id || !sender.tab) { respond(null); return; }
      void onLookalike(m.form === true, sender, (a) => queueAlert(a, transport)).then(respond);
      return true;
    case 'sa:selfHarm':
      if (sender.id === chrome.runtime.id && sender.tab && typeof m.url === 'string' && m.url.length < 8192) {
        void onSelfHarm(m.url, sender, (a) => queueAlert(a, transport));
      }
      return;
    case 'sa:checkIn':
      if (!fromBreathingPage(sender)) { respond(null); return; }
      void checkIn((a) => queueAlert(a, transport)).then(() => transport.connected()).then((connected) => respond({ connected }));
      return true;
    case 'sa:openPin':
      if (sender.id === chrome.runtime.id && sender.tab) void onOpenPin(sender, m.kind === 'chat' ? 'chat' : 'blur');
      return;
    case 'sa:openGuardPin': { // only from the toolbar popup
      const r = guardPinMsgSchema.safeParse(m);
      if (r.success && sender.id === chrome.runtime.id && (sender.url ?? '').startsWith(chrome.runtime.getURL('popup.html'))) void onOpenGuardPin(r.data);
      return;
    }
    case 'sa:pinCancel':
      if (fromPinPage(sender)) void chrome.windows.remove(sender.tab!.windowId).catch(() => {}); // onRemoved sends the cancel
      return;
    case 'sa:isConnected':
      void transport.connected().then((connected) => respond({ connected }));
      return true;
  }
});

chrome.windows.onRemoved.addListener((id) => void onPinWindowClosed(id));
chrome.tabs.onUpdated.addListener((id, info) => { if (info.url) { void onPinTabChanged(id, info.url); forgetTabImages(id); } });
chrome.tabs.onRemoved.addListener((id) => { void onPinTabChanged(id, undefined); forgetTabImages(id); });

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
