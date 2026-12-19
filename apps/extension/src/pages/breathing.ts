// Breathing support page (Task 4.2). It never sees the search words: the tab arrives here without them.
export {};

const PHASES = [
  { cls: 'in', label: 'Inhale', say: 'Breathe in for 4 seconds' },
  { cls: 'hold', label: 'Hold', say: 'Hold for 4 seconds' },
  { cls: 'out', label: 'Exhale', say: 'Breathe out for 4 seconds' },
] as const;
const phaseEl = document.getElementById('phase')!;
const live = document.getElementById('phaseLive')!;
const motionBtn = document.getElementById('motion') as HTMLButtonElement;
const pills = [...document.querySelectorAll<HTMLElement>('.ph')];
let i = 0;
let timer: ReturnType<typeof setInterval> | undefined;

function show() {
  const p = PHASES[i]!;
  document.body.classList.remove('in', 'hold', 'out');
  document.body.classList.add(p.cls);
  phaseEl.textContent = p.label;
  live.textContent = p.say;
  pills.forEach((el, k) => el.classList.toggle('on', k === i));
}
function setMotion(on: boolean) {
  clearInterval(timer);
  document.body.classList.toggle('still', !on);
  motionBtn.setAttribute('aria-pressed', String(!on));
  motionBtn.textContent = on ? 'Pause Motion' : 'Resume Motion';
  if (on) timer = setInterval(() => { i = (i + 1) % PHASES.length; show(); }, 4000);
}
motionBtn.addEventListener('click', () => setMotion(document.body.classList.contains('still')));
show();
setMotion(!matchMedia('(prefers-reduced-motion: reduce)').matches);

const ping = document.getElementById('ping') as HTMLButtonElement;
const status = document.getElementById('pingStatus')!;
ping.addEventListener('click', async () => {
  ping.disabled = true;
  const r = (await chrome.runtime.sendMessage({ type: 'sa:checkIn' }).catch(() => null)) as { connected?: boolean } | null;
  status.textContent = !r ? "Couldn't send the ping. Please tell a trusted adult in person."
    : r.connected ? 'Ping sent. Your parent will check in soon.' : 'Ping saved. It reaches your parent as soon as ShieldArc reconnects.';
  ping.textContent = 'Ping Sent';
});
