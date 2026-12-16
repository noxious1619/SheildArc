import type { AlertInput } from '@shieldarc/shared';
import { z } from 'zod';
import { verdictFor, type Scores, type Verdict } from '../shared/blurDecision';
import { fetchable } from '../shared/fetchable';
import { ensureOffscreen } from './offscreenManager';
import { getCachedPolicy } from './policyCache';

const BACKEND = 'http://127.0.0.1:4000';
const PAUSE_MS = 10 * 60_000;
const ALERT_GAP_MS = 60_000;

export const classifyMsgSchema = z.object({ urls: z.array(z.string().max(12_000_000)).min(1).max(8) });
export const pinMsgSchema = z.object({ pin: z.string().regex(/^\d{4}$/), scope: z.enum(['item', 'pause']) });
const resultsSchema = z.object({
  results: z.array(z.union([
    z.object({ scores: z.record(z.string(), z.number()), ms: z.number() }),
    z.object({ error: z.string(), ms: z.number() }),
  ])),
});

export type ClassifyReply = { off: true } | { results: { verdict: Verdict; ms: number }[] };
type Queue = (a: AlertInput) => Promise<void>;

const hostOf = (url?: string) => { try { return new URL(url ?? '').hostname; } catch { return ''; } };

async function pausedUntil(host: string): Promise<number> {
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

  const unsafe = results.find((r) => r.verdict === 'unsafe');
  const tabId = sender.tab?.id ?? -1;
  if (unsafe && Date.now() - (lastAlert.get(tabId) ?? 0) >= ALERT_GAP_MS) {
    lastAlert.set(tabId, Date.now());
    void queue({ severity: 'high', source: 'blur', title: 'Image hidden', detail: `${top || frameHost} · ${unsafe.ms} ms`, site: top || frameHost || undefined });
  }
  return { results };
}

// The PIN dialog is its own extension window (not an iframe the page could cover or restyle). Each open window
// remembers the page tab that asked for it; storage.session survives the SW going to sleep.
type PinTargets = Record<string, number>; // windowId → page tabId
const pinTargets = async () => ((await chrome.storage.session.get('pinTargets')).pinTargets as PinTargets | undefined) ?? {};
const setPinTargets = (t: PinTargets) => chrome.storage.session.set({ pinTargets: t });

export const fromPinPage = (s: chrome.runtime.MessageSender) =>
  s.id === chrome.runtime.id && s.tab?.windowId !== undefined && (s.url ?? '').startsWith(chrome.runtime.getURL('pin.html'));

/** Opens the Parent PIN window for the tab whose page asked (an open one is closed first, which cancels it). */
export async function onOpenPin(sender: chrome.runtime.MessageSender): Promise<void> {
  const tabId = sender.tab?.id;
  if (tabId === undefined) return;
  for (const w of Object.keys(await pinTargets())) await chrome.windows.remove(Number(w)).catch(() => {});
  const host = hostOf(sender.tab?.url);
  const w = await chrome.windows.create({
    url: `${chrome.runtime.getURL('pin.html')}#host=${encodeURIComponent(host)}`, type: 'popup', width: 420, height: 700, focused: true,
  });
  if (w?.id !== undefined) await setPinTargets({ ...(await pinTargets()), [w.id]: tabId });
}

/** The tab a PIN window acts for, or null if this window isn't one we opened. */
async function targetOf(sender: chrome.runtime.MessageSender): Promise<number | null> {
  return (await pinTargets())[String(sender.tab?.windowId)] ?? null;
}

/** Closing the window (✕, Esc, or the OS close button) cancels: the page closes its pending state, nothing unblurs. */
export async function onPinWindowClosed(windowId: number): Promise<void> {
  const t = await pinTargets();
  const tabId = t[windowId];
  if (tabId === undefined) return;
  delete t[windowId];
  await setPinTargets(t);
  await pinDone(tabId, { ok: false });
}

export type PinReply = { ok: true } | { attemptsLeft: number } | { lockedUntil: string } | { offline: true };

/** Checks the Parent PIN with the backend. Backend down → the PIN can't be checked, so the image stays hidden. */
export async function onPinOverride(m: z.infer<typeof pinMsgSchema>, sender: chrome.runtime.MessageSender, queue: Queue): Promise<PinReply | null> {
  const tabId = await targetOf(sender);
  if (tabId === null) return null;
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

  const host = hostOf((await chrome.tabs.get(tabId).catch(() => undefined))?.url);
  if (m.scope === 'pause') {
    const { blurPause } = await chrome.storage.session.get('blurPause');
    await chrome.storage.session.set({ blurPause: { ...(blurPause as Record<string, number> | undefined), [host]: Date.now() + PAUSE_MS } });
  }
  void queue({
    severity: 'info', source: 'pin', site: host || undefined,
    title: m.scope === 'pause' ? 'Image shield paused 10 min' : 'Hidden image shown',
    detail: `Parent PIN override on ${host || 'a page'}`,
  });
  const t = await pinTargets();
  delete t[String(sender.tab!.windowId)];
  await setPinTargets(t); // before closing, so the close isn't read as a cancel
  await pinDone(tabId, { ok: true, scope: m.scope });
  void chrome.windows.remove(sender.tab!.windowId).catch(() => {});
  return { ok: true };
}

function pinDone(tabId: number, r: { ok: boolean; scope?: 'item' | 'pause' }) {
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
