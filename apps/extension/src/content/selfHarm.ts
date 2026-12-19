// Self-harm search shield (Task 4.2), registered at document_start on search pages while selfHarmShield is on.
// On a match the page is stopped and hidden at once; the SW moves the tab to breathing.html, removes the URL from
// Chrome history and sends the fixed-text alert. The search words go nowhere else.
import { extractQuery, isSelfHarmQuery } from '../shared/selfHarm';

let fired = false;

function matches(href: string): boolean {
  try {
    const q = extractQuery(new URL(href));
    return q !== null && isSelfHarmQuery(q);
  } catch { return false; }
}

function shield(url: string) {
  if (fired) return;
  fired = true;
  window.stop();
  document.documentElement.style.setProperty('visibility', 'hidden', 'important');
  void chrome.runtime.sendMessage({ type: 'sa:selfHarm', url }).catch(() => {});
}

if (matches(location.href)) shield(location.href);

// Single-page searches (YouTube, Google's instant results) change the URL without loading a new document.
type NavEvent = Event & { destination: { url: string }; cancelable: boolean };
(window as unknown as { navigation?: EventTarget }).navigation?.addEventListener('navigate', (e) => {
  const ev = e as NavEvent;
  if (!matches(ev.destination.url)) return;
  if (ev.cancelable) ev.preventDefault(); // the results request is never made
  shield(ev.destination.url);
});
