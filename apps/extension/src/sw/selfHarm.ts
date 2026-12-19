import { CHECK_IN_ALERT_DETAIL, CHECK_IN_ALERT_TITLE, SELF_HARM_ALERT_DETAIL, SELF_HARM_ALERT_TITLE, type AlertInput } from '@shieldarc/shared';
import { extractQuery, isSelfHarmQuery } from '../shared/selfHarm';

type Queue = (a: AlertInput) => Promise<void>;
const ALERT_GAP_MS = 5 * 60_000;

const SEARCH_MATCHES = [
  '*://*.google.com/*', '*://*.google.co.in/*', '*://*.bing.com/*', '*://*.youtube.com/*',
  '*://duckduckgo.com/*', '*://*.duckduckgo.com/*', '*://search.localhost/*',
];
const hostOf = (url?: string) => { try { return new URL(url ?? '').hostname; } catch { return ''; } };

/** A content script reports a crisis search. The URL is re-checked here, used once, and dropped (never stored or sent). */
export async function onSelfHarm(url: string, sender: chrome.runtime.MessageSender, queue: Queue): Promise<void> {
  const tabId = sender.tab?.id;
  let q: string | null = null;
  try { q = extractQuery(new URL(url)); } catch { /* not a URL */ }
  if (tabId === undefined || !q || !isSelfHarmQuery(q) || hostOf(url) !== hostOf(sender.url)) return;
  await chrome.tabs.update(tabId, { url: chrome.runtime.getURL('breathing.html') });
  await chrome.history.deleteUrl({ url }).catch(() => {}); // "Not saved to browser history" on the support page
  // Any page can link or redirect to a crisis search, so the parent gets one alert per window, not one per hit.
  const { selfHarmAlertAt = 0 } = await chrome.storage.session.get('selfHarmAlertAt');
  if (Date.now() - (selfHarmAlertAt as number) < ALERT_GAP_MS) return;
  await chrome.storage.session.set({ selfHarmAlertAt: Date.now() });
  await queue({ severity: 'critical', source: 'selfharm', title: SELF_HARM_ALERT_TITLE, detail: SELF_HARM_ALERT_DETAIL });
}

export const fromBreathingPage = (s: chrome.runtime.MessageSender) =>
  s.id === chrome.runtime.id && (s.url ?? '').startsWith(chrome.runtime.getURL('breathing.html'));

export const checkIn = (queue: Queue) =>
  queue({ severity: 'info', source: 'selfharm', title: CHECK_IN_ALERT_TITLE, detail: CHECK_IN_ALERT_DETAIL });

/** The search-page script runs only while selfHarmShield is on. */
export async function syncSelfHarmScript(on: boolean): Promise<void> {
  const reg = await chrome.scripting.getRegisteredContentScripts({ ids: ['selfharm'] });
  if (on && !reg.length) {
    await chrome.scripting.registerContentScripts([{
      id: 'selfharm', matches: SEARCH_MATCHES, js: ['selfharm.js'], runAt: 'document_start', persistAcrossSessions: true,
    }]);
  } else if (!on && reg.length) await chrome.scripting.unregisterContentScripts({ ids: ['selfharm'] });
}
