import { dateKey, minutesUntil, normalizeDomain, toMinutes, type PermissionReason, type ServerMsg } from '@shieldarc/shared';
import { getCachedPolicy } from '../sw/policyCache';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const q = new URLSearchParams(location.search);
const why = (q.get('why') ?? 'blocked') as 'blocked' | 'scheduled' | 'timeup' | 'bedtime';
// The DNR rule puts the original URL after '#'. Only http(s) is ever navigated back to.
const original = /^https?:\/\//.test(location.hash.slice(1)) ? location.hash.slice(1) : '';
const domain = q.get('d') ?? (original ? normalizeDomain(original) : '');

const fmt12 = (hm: string) => {
  const m = toMinutes(hm), h = Math.floor(m / 60);
  return `${((h + 11) % 12) + 1}:${String(m % 60).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
};
const hm = (min: number) => (min >= 60 ? `${Math.floor(min / 60)}h ${min % 60}m` : `${min}m`);
const PRESET_NAME = { kid: 'Kid', teen: 'Teen', focus: 'Focus', senior: 'Senior' } as const;

async function render() {
  const p = await getCachedPolicy();
  const mode = `${PRESET_NAME[p.preset]} Mode`;
  $('presetPill').textContent = `${mode} Active`;
  $('domainChip').textContent = domain || 'this site';
  $('domainChip').hidden = !domain;
  const copy = {
    blocked: ['Site Paused', `${mode} · Blocked Site`, `Taking a break from ${domain}`, `${domain} is blocked under ${mode} rules.`],
    scheduled: ['Site Paused', `${mode} · Scheduled Block`, `Taking a break from ${domain}`, `${domain} is paused at this time of day.`],
    timeup: ["Time's Up", `${mode} · Daily Limit`, `That's all for ${domain} today`, `Today's screen-time for ${domain} is used up.`],
    bedtime: ['Site Paused', `${mode} · Bedtime Lockout`, `Taking a break${domain ? ` from ${domain}` : ''}`, 'Access is paused right now under your bedtime schedule.'],
  }[why];
  [$('reasonChip').textContent, $('modeChip').textContent, $('title').textContent] = copy.slice(0, 3) as [string, string, string];
  $('sub').textContent = `${copy[3]} Need it for something important? Send a quick request to your parent.`;
  document.title = `ShieldArc · ${copy[2]}`;

  const checks: string[] = [];
  if (why === 'blocked' || why === 'scheduled') checks.push(`Blocked Domain · ${domain}`);
  const timer = p.timers.find((t) => t.domain === domain);
  if (timer) checks.push(`Daily Limit · ${timer.dailyLimitMin} min`);
  if (p.bedtime.enabled) checks.push(`Bedtime Schedule · After ${fmt12(p.bedtime.start)}`);
  $('checks').replaceChildren(...checks.map((c) => Object.assign(document.createElement('li'), { textContent: c })));

  if (why === 'bedtime') {
    const now = new Date();
    const total = (toMinutes(p.bedtime.end) - toMinutes(p.bedtime.start) + 1440) % 1440 || 1440;
    const left = minutesUntil(p.bedtime.end, now);
    $('bedCard').hidden = false;
    $('bedRange').textContent = `${fmt12(p.bedtime.start)} – ${fmt12(p.bedtime.end)}`;
    $('bedLeft').textContent = hm(left);
    const on = Math.round(((total - left) / total) * 12);
    $('bedBar').replaceChildren(...Array.from({ length: 12 }, (_, i) => Object.assign(document.createElement('i'), { className: i < on ? 'on' : '' })));
  }

  if (timer) {
    // Same numbers the enforcement uses (grants included); in Judge Demo Mode one second counts as one minute.
    const s = await chrome.runtime.sendMessage({ type: 'sa:timerStatus', host: domain }).catch(() => null) as
      { used: number; remaining: number | null; judge?: boolean } | null;
    const unit = s?.judge ? 1 : 60, demo = s?.judge ? ' · demo' : '';
    // Shown in the minutes the parent set and approved (in demo mode a grant runs faster than a limit minute).
    const extra = p.grants.filter((g) => g.domain === domain && g.dateKey === dateKey(new Date())).reduce((n, g) => n + g.extraMin, 0);
    const used = Math.floor((s?.used ?? 0) / unit);
    $('timeCard').hidden = false;
    $('usedMin').textContent = `${s?.remaining === 0 ? timer.dailyLimitMin + extra : Math.min(used, timer.dailyLimitMin + extra)}m`;
    $('limitMin').textContent = extra ? `${timer.dailyLimitMin}m + ${extra}m` : `${timer.dailyLimitMin}m`;
    $('leftChip').textContent = `${Math.ceil((s?.remaining ?? 0) / unit)}m left${demo}`;
  }
  $('arcade').hidden = !p.enableArcade;
}

async function renderLink() {
  const r = await chrome.runtime.sendMessage({ type: 'sa:isConnected' }).catch(() => null) as { connected?: boolean } | null;
  const ok = r?.connected === true;
  $('linkPill').classList.toggle('ok', ok);
  $('linkText').textContent = ok ? 'Parent link · Local' : 'Offline · rules still enforced';
}

let reason: PermissionReason = 'homework';
for (const b of document.querySelectorAll<HTMLButtonElement>('.reason')) {
  b.addEventListener('click', () => {
    reason = b.dataset.reason as PermissionReason;
    for (const o of document.querySelectorAll<HTMLButtonElement>('.reason')) {
      o.classList.toggle('on', o === b);
      o.setAttribute('aria-checked', String(o === b));
    }
  });
}

const status = (text: string, ok = true) => {
  $('statusText').textContent = text;
  $('status').querySelector('.dot')!.className = ok ? 'dot ok' : 'dot';
};

let pending = false;
let approved = false;
$('ask').addEventListener('click', async () => {
  if (!domain) { status("This page can't be requested."); return; }
  const note = $<HTMLInputElement>('note').value.trim();
  const r = await chrome.runtime.sendMessage({ type: 'sa:ask', domain, reason, ...(note ? { note } : {}) }).catch(() => null) as { sent?: boolean } | null;
  if (r?.sent) {
    pending = true;
    $<HTMLButtonElement>('ask').disabled = true;
    status('Waiting for parent…');
  } else {
    status("Can't reach the Parent Control Room right now. Rules stay on.", false);
  }
});

$('arcade').addEventListener('click', () => { location.href = 'http://localhost:3000/arcade'; });

const goBack = () => { if (original) location.replace(original); else location.reload(); };
chrome.runtime.onMessage.addListener((m: { type?: string; msg?: ServerMsg }) => {
  if (m?.type !== 'sa:server' || !m.msg) return;
  const msg = m.msg;
  if (msg.type === 'permissionDecision' && pending && msg.domain === domain) {
    pending = false;
    if (msg.approved) {
      approved = true;
      status(`Approved: +${msg.extraMin} min. Reopening…`);
      setTimeout(goBack, 2000); // fallback if the policy broadcast is slow
    } else {
      $<HTMLButtonElement>('ask').disabled = false;
      status('Your parent said not now.', false);
    }
  } else if (msg.type === 'policy' && approved) {
    // The grant arrived in the policy; give the SW a moment to rebuild DNR rules, then go back.
    setTimeout(goBack, 300);
  }
});

void render();
void renderLink();
// A tab Chrome restores at startup opens before the extension reconnects: follow the link state, not just its first value.
chrome.storage.onChanged.addListener((c, area) => { if (area === 'session' && 'connected' in c) void renderLink(); });
