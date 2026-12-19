import { darkPatternSchema, REALITY_LENS_MAX_TEXT, realityLensResponseSchema, type AlertInput, type RealityLensResponse } from '@shieldarc/shared';
import { z } from 'zod';
import { lensAlert } from '../shared/realityLens';
import { BACKEND } from './blur';
import { getCachedPolicy } from './policyCache';

type Queue = (a: AlertInput) => Promise<void>;

export const lensMsgSchema = z.object({ text: z.string().min(1).max(REALITY_LENS_MAX_TEXT) });
export const lensAlertMsgSchema = z.object({ patterns: z.array(darkPatternSchema).min(1).max(8) });
export type LensReply = RealityLensResponse | { offline: true } | { error: string };

/** The page's visible text goes only to the local backend (which never stores it). Down → "Local AI Engine Offline". */
export async function onRealityLens(text: string): Promise<LensReply> {
  if (!(await getCachedPolicy()).guards.realityLens) return { error: 'off' };
  try {
    const res = await fetch(`${BACKEND}/api/ai/reality-lens`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text }), signal: AbortSignal.timeout(20_000),
    });
    if (res.status === 503) return { offline: true };
    if (!res.ok) return { error: res.status === 504 ? 'The local model took too long' : `Check failed (${res.status})` };
    const p = realityLensResponseSchema.safeParse(await res.json());
    return p.success ? p.data : { error: 'Unexpected answer' };
  } catch { return { offline: true }; }
}

const alerted = new Map<string, number>();
/** Once per tab and site per 10 min: the kinds of pattern only, never the page text. */
export function onLensAlert(patterns: z.infer<typeof lensAlertMsgSchema>['patterns'], sender: chrome.runtime.MessageSender, queue: Queue): void {
  let host = '';
  try { host = new URL(sender.tab?.url ?? '').hostname; } catch { return; }
  const k = `${sender.tab?.id}|${host}`;
  if (!host || Date.now() - (alerted.get(k) ?? 0) < 10 * 60_000) return;
  alerted.set(k, Date.now());
  void queue(lensAlert(patterns.map((pattern) => ({ pattern })), host));
}

// Sandbox first (D17); the live shops are unverified until the guided session.
export const LENS_MATCHES = ['*://shop.localhost/*', '*://www.amazon.in/*', '*://www.flipkart.com/*'];

export async function syncRealityLensScript(on: boolean): Promise<void> {
  const reg = await chrome.scripting.getRegisteredContentScripts({ ids: ['realitylens'] });
  if (on && !reg.length) {
    await chrome.scripting.registerContentScripts([{ id: 'realitylens', matches: LENS_MATCHES, js: ['realitylens.js'], runAt: 'document_idle', persistAcrossSessions: true }]);
  } else if (!on && reg.length) await chrome.scripting.unregisterContentScripts({ ids: ['realitylens'] });
}
