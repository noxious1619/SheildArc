import { memeResponseSchema, type AlertInput } from '@shieldarc/shared';
import { z } from 'zod';
import { fetchable } from '../shared/fetchable';
import { memeAlert, memeOverlay, memeStep } from '../shared/meme';
import { BACKEND, pausedUntil } from './blur';
import { ocrInOffscreen } from './doxxing';
import { getCachedPolicy } from './policyCache';

type Queue = (a: AlertInput) => Promise<void>;
export const memeMsgSchema = z.object({ url: z.string().max(12_000_000) });
export type MemeReply = { harmful: false } | { harmful: true; label: string; chip: string | null; ms: number } | { offline: true } | null;

const hostOf = (u?: string) => { try { return new URL(u ?? '').hostname; } catch { return ''; } };
const alerted = new Map<string, number>();

/**
 * An image NSFWJS called safe: read its text on-device, and if there's enough, ask the local LLM. Only the OCR
 * text goes to the local backend (never the image); nothing is stored. Harmful → the content script re-blurs it.
 */
export async function onMeme(url: string, sender: chrome.runtime.MessageSender, queue: Queue): Promise<MemeReply> {
  if (!(await getCachedPolicy()).guards.imageShield) return null;
  if (!fetchable(url, hostOf(sender.url)) || (await pausedUntil(hostOf(sender.tab?.url))) > Date.now()) return null;
  const t0 = Date.now();
  const o = (await ocrInOffscreen(url)) as { text?: string } | undefined;
  if (typeof o?.text !== 'string') return null; // OCR failed: unread, not "no text" (a held meme slot stays hidden)
  if (memeStep(o.text) === 'skip') return { harmful: false };
  let r;
  try {
    const res = await fetch(`${BACKEND}/api/ai/meme`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: o.text.slice(0, 1000) }), signal: AbortSignal.timeout(12_000),
    });
    if (!res.ok) return res.status === 503 ? { offline: true } : null;
    r = memeResponseSchema.parse(await res.json());
  } catch { return { offline: true }; }
  if (!r.harmful) return { harmful: false };
  const top = hostOf(sender.tab?.url), k = `${sender.tab?.id}|${url}`;
  if (Date.now() - (alerted.get(k) ?? 0) > 10 * 60_000) { alerted.set(k, Date.now()); void queue(memeAlert(r, top)); }
  return { harmful: true, ...memeOverlay(r), ms: Date.now() - t0 };
}
