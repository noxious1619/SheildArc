// Lookalike / phishing banner (Task 4.3). Registered at document_end while lookalikeShield is on.
// The SW decides (it re-checks the host and reads lookalikeStrict); this script only reports and draws.
import { lookalikeOf } from '../shared/lookalike';

const brand = lookalikeOf(location.hostname);
// Any place to type counts, not just type=password: phishing kits fake password boxes with text inputs or iframes.
const hasForm = () => !!document.querySelector('input:not([type="hidden" i]):not([type="submit" i]):not([type="button" i]), textarea, iframe, [contenteditable=""], [contenteditable="true"]');
let shown = false;

async function report(form: boolean) {
  const r = (await chrome.runtime.sendMessage({ type: 'sa:lookalike', form }).catch(() => null)) as { show?: boolean; brand?: string } | null;
  if (r?.show && r.brand && !shown) { shown = true; draw(r.brand); return true; }
  return false;
}

// shortcut: a page written against ShieldArc can remove this banner (open or closed shadow root alike);
// the parent's alert is sent by the SW before it draws, so that part can't be stopped. Upgrade: an extension interstitial page.
function draw(real: string) {
  const host = document.createElement('shieldarc-lookalike');
  const root = host.attachShadow({ mode: 'open' });
  root.innerHTML = `<style>
    :host { all: initial; position: fixed; inset: 0 0 auto 0; z-index: 2147483647; }
    .bar { display: flex; align-items: center; gap: 12px; padding: 12px 20px; background: #C81E1E; color: #fff;
      font: 600 16px/1.35 'Plus Jakarta Sans', system-ui, sans-serif; box-shadow: 0 2px 10px rgba(0,0,0,.25); }
    .txt { flex: 1; } b { font-weight: 800; text-decoration: underline; } /* not mono: Consolas draws l like 1, the very trick being warned about */
    small { display: block; font-weight: 400; font-size: 13px; opacity: .92; }
    button { font: inherit; font-size: 14px; color: #fff; background: transparent; border: 1px solid rgba(255,255,255,.7);
      border-radius: 999px; padding: 6px 14px; cursor: pointer; }
    button:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
  </style>
  <div class="bar" role="alert">
    <span aria-hidden="true">⚠</span>
    <span class="txt">This site looks like <b></b> but isn't.
      <small>Don't type a password or bank details here. Checked by ShieldArc on this laptop.</small></span>
    <button type="button">I understand</button>
  </div>`;
  root.querySelector('b')!.textContent = real;
  root.querySelector('button')!.addEventListener('click', () => host.remove());
  document.documentElement.append(host);
}

if (brand) {
  void report(hasForm()).then((ok) => {
    if (ok || hasForm()) return;
    // Login forms are often added after load: report again once a place to type appears.
    const mo = new MutationObserver(() => {
      if (!hasForm()) return;
      mo.disconnect();
      void report(true);
    });
    mo.observe(document.documentElement, { childList: true, subtree: true });
  });
}
