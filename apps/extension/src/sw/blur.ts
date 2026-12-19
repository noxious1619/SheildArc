import { GUARD_IDS, type AlertInput, type GuardId } from '@shieldarc/shared';
import { z } from 'zod';
import { verdictFor, type Scores, type Verdict } from '../shared/blurDecision';
import { fetchable } from '../shared/fetchable';
import { ensureOffscreen } from './offscreenManager';
import { getCachedPolicy } from './policyCache';
import { threadOfTab, unlockThread } from './supervisor';

export const BACKEND = 'http://127.0.0.1:4000';
const PAUSE_MS = 10 * 60_000;
const ALERT_GAP_MS = 60_000;

// The popup's X-Ray HUD: the latest image checks per tab (URL, ms, verdict; never the image itself).
export type XrayLog = Record<string, { host: string; rows: { src: string; ms: number; verdict: Verdict }[] }>;
let xrayChain: Promise<unknown> = Promise.resolve();
function logImages(tabId: number, host: string, rows: XrayLog[string]['rows']) {
  xrayChain = xrayChain.then(async () => {
    const xray = ((await chrome.storage.session.get('xray')).xray as XrayLog | undefined) ?? {};
    const prev = xray[tabId]?.host === host ? xray[tabId]!.rows : [];
    xray[tabId] = { host, rows: [...rows, ...prev].slice(0, 12) };
    await chrome.storage.session.set({ xray });
  }).catch(() => {});
}
export function forgetTabImages(tabId: number) {
  xrayChain = xrayChain.then(async () => {
    const xray = (await chrome.storage.session.get('xray')).xray as XrayLog | undefined;
    if (xray?.[tabId]) { delete xray[tabId]; await chrome.storage.session.set({ xray }); }
  }).catch(() => {});
}

export const classifyMsgSchema = z.object({ urls: z.array(z.string().max(12_000_000)).min(1).max(8) });
export const pinMsgSchema = z.object({ pin: z.string().regex(/^\d{4}$/), scope: z.enum(['item', 'pause', 'unlock', 'guard']) });
export type PinKind = 'blur' | 'chat' | 'guard';
const SCOPES: Record<PinKind, readonly string[]> = { blur: ['item', 'pause'], chat: ['unlock'], guard: ['guard'] };
export const guardPinMsgSchema = z.object({ guard: z.enum(GUARD_IDS), on: z.boolean() });
const GUARD_LABEL: Record<GuardId, string> = {
  imageShield: 'Pre-Paint Blur', selfHarmShield: 'Self-Harm Shield', lookalikeShield: 'Lookalike Shield',
  chatbotSupervisor: 'AI Chat Guard', realityLens: 'Reality Lens', antiDoxxing: 'Anti-Doxxing',
};
const resultsSchema = z.object({
  results: z.array(z.union([
    z.object({ scores: z.record(z.string(), z.number()), ms: z.number() }),
    z.object({ error: z.string(), ms: z.number() }),
  ])),
});

export type ClassifyReply = { off: true } | { results: { verdict: Verdict; ms: number }[] };
type Queue = (a: AlertInput) => Promise<void>;

const hostOf = (url?: string) => { try { return new URL(url ?? '').hostname; } catch { return ''; } };

export async function pausedUntil(host: string): Promise<number> {
  const { blurPause } = await chrome.storage.session.get('blurPause');
  return (blurPause as Record<string, number> | undefined)?.[host] ?? 0;
}

const lastAlert = new Map<number, number>();

export async function onClassify(urls: string[], sender: chrome.runtime.MessageSender, queue: Queue): Promise<ClassifyReply> {
  const p = await getCachedPolicy();
  if (!p.guards.imageShield) return { off: true };
  const top = hostOf(sender.tab?.url);
  if ((await pausedUntil(top)) > Date.now()) return { results: urls.map(() => ({ verdict: 'safe', ms: 0 })) };

  const frameHost = hostOf(sender.url);
  const ok = urls.map((u) => fetchable(u, frameHost));
  const toFetch = urls.filter((_, i) => ok[i]);
  let raw: z.infer<typeof resultsSchema>['results'] = [];
  if (toFetch.length) {
    try {
      await ensureOffscreen();
      const r = resultsSchema.safeParse(await chrome.runtime.sendMessage({ type: 'sa:classifyImgs', urls: toFetch }));
      if (r.success && r.data.results.length === toFetch.length) raw = r.data.results;
    } catch { /* offscreen gone: every image below becomes 'review' (fail closed) */ }
  }
  let j = 0;
  const results = urls.map((_, i) => {
    const r = ok[i] ? raw[j++] : undefined;
    if (!r) return { verdict: 'review' as Verdict, ms: 0 };
    return { verdict: verdictFor('scores' in r ? { scores: r.scores as Scores } : r, p.sensitivity), ms: r.ms };
  });

  const tabId = sender.tab?.id ?? -1;
  if (tabId >= 0 && top) void logImages(tabId, top, urls.map((u, i) => ({ src: u.startsWith('data:') ? 'data:' : u.slice(0, 300), ...results[i]! })));
  const unsafe = results.find((r) => r.verdict === 'unsafe');
  if (unsafe && Date.now() - (lastAlert.get(tabId) ?? 0) >= ALERT_GAP_MS) {
    lastAlert.set(tabId, Date.now());
    void queue({ severity: 'high', source: 'blur', title: 'Image hidden', detail: `${top || frameHost} · ${unsafe.ms} ms`, site: top || frameHost || undefined });
  }
  return { results };
}

// The PIN dialog is its own extension window (not an iframe the page could cover or restyle). Each open window
// remembers the page tab that asked for it; storage.session survives the SW going to sleep.
// windowId → the page tab, the host the parent saw, what the PIN is for, and (chat) the conversation it unlocks
type PinTargets = Record<string, { tabId: number; host: string; kind?: PinKind; thread?: string; guard?: GuardId; on?: boolean }>;
const pinTargets = async () => ((await chrome.storage.session.get('pinTargets')).pinTargets as PinTargets | undefined) ?? {};
const setPinTargets = (t: PinTargets) => chrome.storage.session.set({ pinTargets: t });

export const fromPinPage = (s: chrome.runtime.MessageSender) =>
  s.id === chrome.runtime.id && s.tab?.windowId !== undefined && (s.url ?? '').startsWith(chrome.runtime.getURL('pin.html'));

/** Opens the Parent PIN window for the tab whose page asked; that tab's earlier PIN window (only that one) is cancelled. */
export async function onOpenPin(sender: chrome.runtime.MessageSender, kind: PinKind = 'blur'): Promise<void> {
  const tabId = sender.tab?.id;
  const host = hostOf(sender.tab?.url);
  if (tabId === undefined || !host) return;
  for (const [w, t] of Object.entries(await pinTargets())) if (t.tabId === tabId) await chrome.windows.remove(Number(w)).catch(() => {});
  const w = await chrome.windows.create({
    url: `${chrome.runtime.getURL('pin.html')}#host=${encodeURIComponent(host)}&for=${kind}`, type: 'popup', width: 420, height: 700, focused: true,
  });
  if (w?.id !== undefined) await setPinTargets({ ...(await pinTargets()), [w.id]: { tabId, host, kind, ...(kind === 'chat' ? { thread: threadOfTab(sender.url) } : {}) } });
}

/** A quick toggle in the popup (Task 2.6): the change needs the Parent PIN and goes to the backend, never applied here. */
export async function onOpenGuardPin(m: z.infer<typeof guardPinMsgSchema>): Promise<void> {
  for (const [w, t] of Object.entries(await pinTargets())) if (t.kind === 'guard') await chrome.windows.remove(Number(w)).catch(() => {});
  const w = await chrome.windows.create({
    url: `${chrome.runtime.getURL('pin.html')}#for=guard&guard=${m.guard}&on=${m.on ? 1 : 0}`, type: 'popup', width: 420, height: 700, focused: true,
  });
  if (w?.id !== undefined) await setPinTargets({ ...(await pinTargets()), [w.id]: { tabId: -1, host: '', kind: 'guard', guard: m.guard, on: m.on } });
}

/** The page tab navigated away or closed: its PIN window no longer matches what the parent saw, so cancel it. */
export async function onPinTabChanged(tabId: number, newUrl: string | undefined): Promise<void> {
  for (const [w, t] of Object.entries(await pinTargets())) {
    if (t.tabId === tabId && (newUrl === undefined || hostOf(newUrl) !== t.host)) await chrome.windows.remove(Number(w)).catch(() => {});
  }
}

/** Closing the window (✕, Esc, or the OS close button) cancels: the page clears its pending state, nothing unblurs. */
export async function onPinWindowClosed(windowId: number): Promise<void> {
  const t = await pinTargets();
  const target = t[windowId];
  if (!target) return;
  delete t[windowId];
  await setPinTargets(t);
  if (target.kind !== 'guard') await pinDone(target.tabId, { ok: false, kind: target.kind ?? 'blur' });
}

export type PinReply = { ok: true } | { attemptsLeft: number } | { lockedUntil: string } | { offline: true };

/** Checks the Parent PIN with the backend. Backend down → the PIN can't be checked, so the image stays hidden. */
export async function onPinOverride(m: z.infer<typeof pinMsgSchema>, sender: chrome.runtime.MessageSender, queue: Queue): Promise<PinReply | null> {
  const target = (await pinTargets())[String(sender.tab?.windowId)];
  if (!target) return null;
  const { tabId, host } = target;
  const kind = target.kind ?? 'blur';
  if (!SCOPES[kind].includes(m.scope)) return null; // a chat PIN window can't pause the image shield, and back
  // The tab must still show the site the parent was asked about (it may have navigated while the window was open).
  if (kind !== 'guard' && hostOf((await chrome.tabs.get(tabId).catch(() => undefined))?.url) !== host) {
    void chrome.windows.remove(sender.tab!.windowId).catch(() => {});
    return null;
  }
  let res: Response;
  try {
    res = await fetch(`${BACKEND}/api/auth/pin`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ pin: m.pin }), signal: AbortSignal.timeout(5000),
    });
  } catch { return { offline: true }; }
  const body = (await res.json().catch(() => ({}))) as { attemptsLeft?: number; lockedUntil?: string };
  if (res.status === 429) return { lockedUntil: String(body.lockedUntil ?? '') };
  if (!res.ok) return res.status === 401 ? { attemptsLeft: Number(body.attemptsLeft ?? 0) } : { offline: true };

  if (kind === 'guard') {
    if (!target.guard || target.on === undefined || !(await patchGuard((body as { token?: string }).token, target.guard, target.on))) return { offline: true };
    const t = await pinTargets();
    delete t[String(sender.tab!.windowId)];
    await setPinTargets(t);
    void chrome.windows.remove(sender.tab!.windowId).catch(() => {});
    return { ok: true }; // the backend logs the change and broadcasts the new policy; it reaches this SW like any other
  }

  if (m.scope === 'pause') {
    const { blurPause } = await chrome.storage.session.get('blurPause');
    await chrome.storage.session.set({ blurPause: { ...(blurPause as Record<string, number> | undefined), [host]: Date.now() + PAUSE_MS } });
  }
  if (m.scope === 'unlock' && target.thread) await unlockThread(target.thread);
  void queue({
    severity: 'info', source: 'pin', site: host,
    title: m.scope === 'unlock' ? 'Chatbot thread unlocked' : m.scope === 'pause' ? 'Image shield paused 10 min' : 'Hidden image shown',
    detail: `Parent PIN override on ${host}`,
  });
  const t = await pinTargets();
  delete t[String(sender.tab!.windowId)];
  await setPinTargets(t); // before closing, so the close isn't read as a cancel
  await pinDone(tabId, { ok: true, scope: m.scope, kind });
  void chrome.windows.remove(sender.tab!.windowId).catch(() => {});
  return { ok: true };
}

/** PATCH the latest policy's guards (read fresh, so another change made meanwhile isn't undone). */
async function patchGuard(token: string | undefined, guard: GuardId, on: boolean): Promise<boolean> {
  if (!token) return false;
  try {
    const cur = await fetch(`${BACKEND}/api/policy`, { signal: AbortSignal.timeout(5000) }).then((r) => r.json()) as { guards?: Record<GuardId, boolean> };
    if (!cur.guards) return false;
    const res = await fetch(`${BACKEND}/api/policy`, {
      method: 'PATCH', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify({ guards: { ...cur.guards, [guard]: on } }), signal: AbortSignal.timeout(5000),
    });
    return res.ok;
  } catch { return false; }
}
export const guardLabel = (g: GuardId) => GUARD_LABEL[g];

function pinDone(tabId: number, r: { ok: boolean; kind: PinKind; scope?: z.infer<typeof pinMsgSchema>['scope'] }) {
  return chrome.tabs.sendMessage(tabId, { type: 'sa:pinDone', ...r }).catch(() => {});
}

/** The blur CSS + script run only while imageShield is on; a manifest-declared stylesheet could not be removed. */
export async function syncBlurScript(on: boolean): Promise<void> {
  const reg = await chrome.scripting.getRegisteredContentScripts({ ids: ['blur'] });
  if (on && !reg.length) {
    await chrome.scripting.registerContentScripts([{
      id: 'blur', matches: ['<all_urls>'], excludeMatches: ['http://localhost:3000/*'],
      css: ['blur.css'], js: ['blur.js'], runAt: 'document_start', allFrames: true, persistAcrossSessions: true,
    }]);
  } else if (!on && reg.length) {
    await chrome.scripting.unregisterContentScripts({ ids: ['blur'] });
    // Pages that are already open keep the stylesheet: tell their scripts to switch the blur off.
    for (const t of await chrome.tabs.query({})) if (t.id) void chrome.tabs.sendMessage(t.id, { type: 'sa:blurOff' }).catch(() => {});
  }
}
