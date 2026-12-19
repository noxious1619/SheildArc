import type { AlertInput } from '@shieldarc/shared';
import { lookalikeOf } from '../shared/lookalike';
import { getCachedPolicy } from './policyCache';

type Queue = (a: AlertInput) => Promise<void>;
const alerted = new Map<number, string>(); // tabId → host already reported

/** From lookalike.js: the host is re-derived from the sender, never taken from the page. */
export async function onLookalike(password: boolean, sender: chrome.runtime.MessageSender, queue: Queue) {
  const tabId = sender.tab?.id;
  let host = '';
  try { host = new URL(sender.url ?? '').hostname; } catch { /* no URL */ }
  const brand = host ? lookalikeOf(host) : null;
  const p = await getCachedPolicy();
  if (tabId === undefined || !brand || !p?.guards.lookalikeShield || !(password || p.lookalikeStrict)) return { show: false };
  if (alerted.get(tabId) !== host) {
    alerted.set(tabId, host);
    void queue({ severity: 'high', source: 'lookalike', title: 'Lookalike site warned', detail: `${host} imitates ${brand}`, site: host });
  }
  return { show: true, brand };
}

export async function syncLookalikeScript(on: boolean): Promise<void> {
  const reg = await chrome.scripting.getRegisteredContentScripts({ ids: ['lookalike'] });
  if (on && !reg.length) {
    await chrome.scripting.registerContentScripts([{
      id: 'lookalike', matches: ['http://*/*', 'https://*/*'], excludeMatches: ['http://localhost:3000/*'],
      js: ['lookalike.js'], runAt: 'document_end', persistAcrossSessions: true,
    }]);
  } else if (!on && reg.length) await chrome.scripting.unregisterContentScripts({ ids: ['lookalike'] });
}
