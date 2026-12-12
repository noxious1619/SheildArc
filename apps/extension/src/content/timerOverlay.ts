// Countdown pill on timed sites (Task 2.4). Time's up is enforced by the service worker (it moves the tab to the
// block page), so this script is only a display + a 5 s usage tick. Removing it doesn't unlock anything.
import type { TimerStatus } from '../sw/usage';

const host = location.hostname;
const font = chrome.runtime.getURL('fonts/pjs-600.woff2');
const root = document.createElement('shieldarc-timer');
const shadow = root.attachShadow({ mode: 'open' });
shadow.innerHTML = `<style>
@font-face { font-family: 'PJS'; src: url(${font}) format('woff2'); }
.pill { position: fixed; top: 14px; right: 14px; z-index: 2147483647; background: #141619; color: #fff; border-radius: 999px;
  padding: 8px 14px; font: 13px 'PJS', system-ui, sans-serif; box-shadow: 0 4px 14px rgba(0,0,0,.25); display: flex; gap: 8px; }
.pill b { color: #96C2FF; font-family: ui-monospace, Consolas, monospace; }
</style>
<div class="pill" hidden role="timer" aria-label="Screen time left"><span>ShieldArc · time left</span><b id="left"></b></div>`;
document.documentElement.append(root);
const pill = shadow.querySelector<HTMLElement>('.pill')!;
const left = shadow.getElementById('left')!;

let remaining: number | null = null;
const fmt = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
// Visible counts, focused or not (a second monitor still counts).
const visible = () => document.visibilityState === 'visible';
const send = (m: object) => chrome.runtime.sendMessage(m).catch(() => null) as Promise<TimerStatus | null>;

function apply(s: TimerStatus | null) {
  if (!s || s.remaining === null) return;
  remaining = s.remaining;
  pill.hidden = false;
  left.textContent = fmt(remaining);
}

let n = 0;
setInterval(async () => {
  n++;
  if (n % 5 === 0) apply(await send({ type: 'sa:tick', host, visible: visible() }));
  else if (remaining !== null && remaining > 0 && visible()) left.textContent = fmt(--remaining);
}, 1000);
void send({ type: 'sa:timerStatus', host }).then(apply);
