import { captionResponseSchema, piiKindSchema, type AlertInput, type CaptionResponse } from '@shieldarc/shared';
import { z } from 'zod';
import { alertFor } from '../shared/doxxing';
import { BACKEND } from './blur';
import { ensureOffscreen } from './offscreenManager';
import { getCachedPolicy } from './policyCache';

type Queue = (a: AlertInput) => Promise<void>;

// The photo travels content script → SW → offscreen document only (all inside the extension), never to the backend.
export const ocrMsgSchema = z.object({ src: z.string().startsWith('data:image/').max(28e6) });
export const captionMsgSchema = z.object({ text: z.string().min(1).max(1000) });
export const doxxAlertSchema = z.object({
  gps: z.boolean(), photoKinds: z.array(piiKindSchema).max(6), captionKinds: z.array(piiKindSchema).max(6), contextRisks: z.number().int().min(0).max(20),
});

export async function onOcr(src: string): Promise<unknown> {
  if (!(await getCachedPolicy()).guards.antiDoxxing) return { error: 'off', ms: 0 };
  return ocrInOffscreen(src);
}

/** OCR in the offscreen document (shared with Meme Shield). */
export async function ocrInOffscreen(src: string): Promise<unknown> {
  // Just after the offscreen document is created its listener may not be up yet ("Receiving end does not exist"):
  // retry briefly rather than report "no text" for a photo that was never read.
  for (let i = 0; ; i++) {
    await ensureOffscreen();
    const r = await chrome.runtime.sendMessage({ type: 'sa:ocr', src }).catch(() => undefined);
    if (r !== undefined || i === 10) return r ?? { error: 'OCR not ready', ms: 0 };
    await new Promise((ok) => setTimeout(ok, 300));
  }
}

/** The caption only (never the photo) goes to the local backend. Down or failing → 'offline': the regexes still run. */
export async function onCaption(text: string): Promise<CaptionResponse | 'offline'> {
  try {
    const res = await fetch(`${BACKEND}/api/ai/caption`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text }), signal: AbortSignal.timeout(12_000),
    });
    const p = res.ok ? captionResponseSchema.safeParse(await res.json()) : null;
    return p?.success ? p.data : 'offline';
  } catch { return 'offline'; }
}

export function onDoxxAlert(f: z.infer<typeof doxxAlertSchema>, sender: chrome.runtime.MessageSender, queue: Queue): void {
  let site: string | undefined;
  try { site = new URL(sender.url ?? '').hostname || undefined; } catch { /* none */ }
  void queue({ ...alertFor(f), site });
}

// Sandbox first (D17); the live entries hold a selected photo until it's checked (no compose form needed).
export const DOXXING_MATCHES = ['*://social-feed.localhost/compose*', '*://www.instagram.com/*', '*://www.facebook.com/*', '*://x.com/*'];

export async function syncDoxxingScript(on: boolean): Promise<void> {
  const reg = await chrome.scripting.getRegisteredContentScripts({ ids: ['doxxing'] });
  if (on && !reg.length) {
    await chrome.scripting.registerContentScripts([{ id: 'doxxing', matches: DOXXING_MATCHES, js: ['doxxing.js'], runAt: 'document_idle', persistAcrossSessions: true }]);
  } else if (!on && reg.length) await chrome.scripting.unregisterContentScripts({ ids: ['doxxing'] });
}
