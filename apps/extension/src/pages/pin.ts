export {}; // a module, not a global script
// Parent PIN Override (Task 4.1). This page runs in the extension's origin inside an iframe, so the website
// around it can't read the digits. The SW checks the PIN with the backend; offline, nothing is unblurred.

type Reply = { ok: true } | { attemptsLeft: number } | { lockedUntil: string } | { offline: true } | null;

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const pin = $<HTMLInputElement>('pin');
const go = $<HTMLButtonElement>('go');
const status = $('status');
const dots = [...document.querySelectorAll<HTMLSpanElement>('.dots span')];
let scope: 'item' | 'pause' = 'item';
let busy = false;

$('host').textContent = new URLSearchParams(location.hash.slice(1)).get('host') ?? '';

function render() {
  const n = pin.value.length;
  dots.forEach((d, i) => { d.classList.toggle('on', i < n); d.classList.toggle('next', i === n); });
  go.disabled = n !== 4 || busy;
  go.textContent = n === 4 ? 'Unlock' : 'Enter 4-Digit PIN';
}
function say(text: string, err = false) {
  status.textContent = text;
  status.parentElement!.classList.toggle('err', err);
}
function type(k: string) {
  if (k === 'clear') pin.value = '';
  else if (k === 'back') pin.value = pin.value.slice(0, -1);
  else if (/^\d$/.test(k) && pin.value.length < 4) pin.value += k;
  render();
  pin.focus();
}

document.querySelectorAll<HTMLButtonElement>('.pad button').forEach((b) => b.addEventListener('click', () => type(b.dataset.k!)));
document.querySelectorAll<HTMLButtonElement>('.scope').forEach((b) => b.addEventListener('click', () => {
  scope = b.dataset.scope as typeof scope;
  document.querySelectorAll('.scope').forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-checked', String(x === b)); });
}));
pin.addEventListener('input', () => { pin.value = pin.value.replace(/\D/g, '').slice(0, 4); render(); });
pin.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !go.disabled) void submit(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') cancel(); });
$('close').addEventListener('click', cancel);
go.addEventListener('click', () => void submit());

function cancel() { void chrome.runtime.sendMessage({ type: 'sa:pinCancel' }).catch(() => {}); }

async function submit() {
  busy = true; render(); say('Checking…');
  const r: Reply = await chrome.runtime.sendMessage({ type: 'sa:pinOverride', pin: pin.value, scope }).catch(() => null);
  busy = false; pin.value = ''; render();
  if (!r) say("Couldn't reach ShieldArc. The image stays hidden.", true);
  else if ('ok' in r) say('Unlocked');
  else if ('attemptsLeft' in r) say(`Wrong PIN · ${r.attemptsLeft} attempt${r.attemptsLeft === 1 ? '' : 's'} left`, true);
  else if ('lockedUntil' in r) {
    const s = Math.max(0, Math.ceil((Date.parse(r.lockedUntil) - Date.now()) / 1000));
    say(`Too many tries · locked for ${s} s`, true);
  } else say("The ShieldArc backend is offline, so the PIN can't be checked. The image stays hidden.", true);
}

render();
pin.focus();
