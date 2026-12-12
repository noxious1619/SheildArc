// Countdown pill + "Time's up" overlay on timed sites (Task 2.4). Runs in a shadow root so the site's CSS can't touch it.
import type { TimerStatus } from '../sw/usage';

const host = location.hostname;
const font = chrome.runtime.getURL('fonts/pjs-600.woff2');
const root = document.createElement('shieldarc-timer');
const shadow = root.attachShadow({ mode: 'open' }); // closed adds nothing: the page can remove the host element anyway
shadow.innerHTML = `<style>
@font-face { font-family: 'PJS'; src: url(${font}) format('woff2'); }
* { box-sizing: border-box; font-family: 'PJS', system-ui, sans-serif; }
.pill { position: fixed; top: 14px; right: 14px; z-index: 2147483647; background: #141619; color: #fff; border-radius: 999px;
  padding: 8px 14px; font-size: 13px; box-shadow: 0 4px 14px rgba(0,0,0,.25); display: flex; gap: 8px; align-items: center; }
.pill b { color: #96C2FF; font-family: ui-monospace, Consolas, monospace; }
.over { position: fixed; inset: 0; z-index: 2147483647; background: rgba(20,22,25,.92); display: grid; place-items: center; }
.card { background: #fff; color: #141619; border-radius: 24px; padding: 36px; width: min(460px, 92vw); text-align: center; }
h1 { font-size: 28px; margin: 0 0 8px; } p { color: #6B7280; margin: 0 0 24px; line-height: 1.5; }
button { background: #1A75FF; color: #fff; border: 0; border-radius: 999px; padding: 14px 24px; font-size: 16px; cursor: pointer; width: 100%; }
button:disabled { opacity: .6; } button:focus-visible { outline: 3px solid #96C2FF; outline-offset: 2px; }
.st { margin-top: 14px; font-size: 14px; color: #6B7280; min-height: 1.2em; }
.toast { position: fixed; bottom: 24px; left: 50%; transform: translateX(-50%); z-index: 2147483647; background: #16A34A; color: #fff;
  padding: 12px 20px; border-radius: 999px; font-size: 15px; }
</style>
<div class="pill" hidden><span>ShieldArc · time left</span><b id="left"></b></div>`;
document.documentElement.append(root);
const pill = shadow.querySelector<HTMLElement>('.pill')!;
const left = shadow.getElementById('left')!;

let remaining: number | null = null;
let overlay: HTMLElement | null = null;
let asked = false;
let domain = host;

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
const visible = () => document.visibilityState === 'visible' && document.hasFocus();
const ask = <T>(m: object) => chrome.runtime.sendMessage(m).catch(() => null) as Promise<T | null>;

function showOverlay() {
  overlay = document.createElement('div');
  overlay.className = 'over';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.innerHTML = `<div class="card"><h1>Time's up for today</h1>
    <p>Your daily time on <b></b> is used up. Need a little longer? Ask your parent.</p>
    <button>Ask Parent for +10m</button><div class="st" role="status" aria-live="polite"></div></div>`;
  overlay.querySelector('b')!.textContent = domain;
  const btn = overlay.querySelector('button')!;
  const st = overlay.querySelector<HTMLElement>('.st')!;
  btn.addEventListener('click', async () => {
    const r = await ask<{ sent?: boolean }>({ type: 'sa:ask', domain, reason: 'ten_mins' });
    if (r?.sent) { asked = true; btn.disabled = true; st.textContent = 'Waiting for parent…'; }
    else st.textContent = "Can't reach the Parent Control Room right now.";
  });
  shadow.append(overlay);
  btn.focus();
}

function toast(text: string) {
  const t = document.createElement('div');
  t.className = 'toast';
  t.setAttribute('role', 'status');
  t.textContent = text;
  shadow.append(t);
  setTimeout(() => t.remove(), 4000);
}

function apply(s: TimerStatus | null) {
  if (!s || s.remaining === null) return;
  domain = s.domain ?? host;
  remaining = s.remaining;
  pill.hidden = false;
  left.textContent = fmt(remaining);
  if (s.timeUp && !overlay) showOverlay();
  if (!s.timeUp && overlay) {
    overlay.remove();
    overlay = null;
    if (asked) toast('+10 min approved');
    asked = false;
  }
}

let n = 0;
setInterval(async () => {
  n++;
  if (overlay) {
    for (const v of document.querySelectorAll('video')) v.pause();
    apply(await ask<TimerStatus>({ type: 'sa:timerStatus', host })); // poll every 1 s for the parent's grant
  } else if (n % 5 === 0) {
    apply(await ask<TimerStatus>({ type: 'sa:tick', host, visible: visible() }));
  } else if (remaining !== null && remaining > 0 && visible()) {
    left.textContent = fmt(--remaining);
  }
}, 1000);
void ask<TimerStatus>({ type: 'sa:timerStatus', host }).then(apply);
