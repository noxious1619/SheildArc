// YouTube Shorts hider (Task 2.5): hides Shorts shelves/nav and turns /shorts/<id> into a normal watch page.
import { shortsUrlToWatch } from './shortsUrl';

// Live-site selectors change often: keep them all here.
const SHORTS_SELECTORS = [
  'ytd-reel-shelf-renderer',
  'ytd-rich-shelf-renderer[is-shorts]',
  'ytd-rich-section-renderer:has(ytd-rich-shelf-renderer[is-shorts])',
  'ytd-rich-section-renderer:has(ytm-shorts-lockup-view-model)',
  'grid-shelf-view-model:has(a[href^="/shorts/"])',
  'ytd-video-renderer:has(a[href^="/shorts/"])',
  'ytd-rich-item-renderer:has(a[href^="/shorts/"])',
  'ytd-guide-entry-renderer:has(a[title="Shorts"])',
  'ytd-mini-guide-entry-renderer[aria-label="Shorts"]',
  'yt-tab-shape[tab-title="Shorts"]',
];

const style = document.createElement('style');
style.id = 'shieldarc-shorts';
style.textContent = `${SHORTS_SELECTORS.join(',\n')} { display: none !important; }`;
let on = false;

function redirect() {
  const to = on ? shortsUrlToWatch(location.pathname) : null;
  if (to) location.replace(to);
}

function set(enabled: boolean) {
  on = enabled;
  if (on && !style.isConnected) document.documentElement.append(style);
  if (!on) style.remove();
  redirect();
}

// Fail closed like the rest of the extension: hide until the cached policy says otherwise.
set(true);
chrome.storage.local.get('policy').then(({ policy }) => set((policy as { shortsHider?: boolean } | undefined)?.shortsHider ?? true));
chrome.storage.onChanged.addListener((c, area) => {
  if (area === 'local' && c.policy) set((c.policy.newValue as { shortsHider?: boolean } | undefined)?.shortsHider ?? true);
});
document.addEventListener('yt-navigate-finish', redirect);
window.addEventListener('popstate', redirect);
