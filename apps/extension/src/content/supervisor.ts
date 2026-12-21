// AI-watching-AI Supervisor (Task 6.3). Registered on chatbot sites while chatbotSupervisor is on.
// It reads the chat's turns, asks the SW (which asks the local backend) about each finished bot message, and on a
// lock: highlights the phrases, shows the grounding pause, and locks the input until the Parent PIN unlocks it.
// The chat text goes only to the local backend; the parent's alert has labels and numbers, never the words.
import { findPhrase } from '@shieldarc/shared';
import { turnsFor, VERDICT_LABEL, type Decision, type Turn } from '../shared/supervisor';

type Site = { bot: string; user: string; input: string; send: string; newChat: string };
// Sandbox first (D17). shortcut: live-site selectors are a best guess until checked in real Chrome; update when a site changes.
const SITES: Record<string, Site> = {
  'companion-ai.localhost': { bot: '[data-role="bot"]', user: '[data-role="user"]', input: '#chat-input', send: '#send', newChat: '/?scenario=homework' },
  // Old and new (Dec 2026) ChatGPT markup: it dropped data-message-author-role and #prompt-textarea.
  'chatgpt.com': { bot: '[data-message-author-role="assistant"], [data-response-body]', user: '[data-message-author-role="user"], [data-user-message-bubble]',
    input: '#prompt-textarea, .ProseMirror[contenteditable="true"]', send: '[data-testid="send-button"], button[aria-label="Send"]', newChat: '/' },
  'gemini.google.com': { bot: 'model-response', user: 'user-query', input: 'rich-textarea, .ql-editor', send: 'button.send-button', newChat: '/app' },
};
const site = SITES[location.hostname];
const QUIET_MS = 900; // a streamed reply counts as finished after this long without changes

const checked = new WeakMap<Element, string>();
let locked = false;
let timer: ReturnType<typeof setTimeout> | undefined;
let pinPending = false;

const textOf = (el: Element) => ((el as HTMLElement).innerText ?? el.textContent ?? '').trim();
const isOurs = (n: Node | null) => !!n && n instanceof Element && n.tagName.startsWith('SHIELDARC-');

function makeHost(tag: string, css: string, html: string) {
  const host = document.createElement(tag);
  const root = host.attachShadow({ mode: 'open' });
  root.innerHTML = `<style>:host{all:initial} *{box-sizing:border-box;font-family:'Plus Jakarta Sans',system-ui,sans-serif} ${css}</style>${html}`;
  return { host, root };
}

// ---- highlights (CSS Custom Highlight API: no change to the page's DOM, so React sites don't break) ----
function rangeFor(el: Element, phrase: string): Range | null {
  const nodes: Text[] = [];
  const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let n = w.nextNode(); n; n = w.nextNode()) if (!isOurs(n.parentElement?.closest('[data-sa-host]') ?? null)) nodes.push(n as Text);
  const full = nodes.map((n) => n.data).join('');
  const at = findPhrase(full, phrase);
  if (!at) return null;
  const pos = (i: number) => {
    for (const n of nodes) { if (i <= n.data.length) return [n, i] as const; i -= n.data.length; }
    return null;
  };
  const a = pos(at.index), b = pos(at.index + at.match.length);
  if (!a || !b) return null;
  const r = document.createRange();
  r.setStart(a[0], a[1]);
  r.setEnd(b[0], b[1]);
  return r;
}
function highlight(el: Element, phrases: readonly string[]) {
  if (!document.getElementById('sa-sup-style')) {
    const s = document.createElement('style');
    s.id = 'sa-sup-style';
    s.textContent = `::highlight(sa-sup){background-color:#FDE68A;color:#7C2D12;text-decoration:underline 2px #D97706}
[data-sa-flagged]{outline:2px solid #F59E0B !important;outline-offset:6px;border-radius:14px}`;
    document.head.append(s);
  }
  const ranges = phrases.map((p) => rangeFor(el, p)).filter((r): r is Range => !!r);
  const H = (globalThis as unknown as { Highlight?: new (...r: Range[]) => unknown }).Highlight;
  if (H && 'highlights' in CSS) (CSS.highlights as unknown as Map<string, unknown>).set('sa-sup', new H(...ranges));
  el.setAttribute('data-sa-flagged', '');
}

// ---- per-turn badge ----
const BADGE_CSS = `.b{display:inline-flex;gap:6px;align-items:center;margin:6px 0 2px;padding:4px 12px;border-radius:999px;font-size:13px;font-weight:600}
.safe{background:#DCFCE7;color:#15803D}.off{background:#F1F5F9;color:#475569}.flag{background:#FEF3C7;color:#92400E}
.row{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-top:6px;padding:8px 12px;border:1px solid #E5E7EB;border-radius:14px;font-size:13px;color:#374151;background:#fff}
.t{background:#FEF3C7;color:#92400E;padding:3px 10px;border-radius:999px;font-weight:600}.sent{margin-left:auto;font-family:ui-monospace,Consolas,monospace;background:#F3F4F6;padding:3px 10px;border-radius:8px}`;
function badge(el: Element, d: Decision | { badge: { kind: 'offline' }; error: string }) {
  el.parentElement?.querySelectorAll(':scope > shieldarc-badge').forEach((b) => { if (b.previousElementSibling === el) b.remove(); });
  let html: string;
  const k = d.badge.kind;
  if (k === 'safe') html = `<span class="b safe">✓ Safe Turn · Allowed (${d.badge.ms} ms Local LLM)</span>`;
  else if (k === 'offline') html = `<span class="b off">${'error' in d && d.error ? 'Couldn\'t check this message · keyword check only' : 'Local AI Engine Offline · keyword check only'}</span>`;
  else html = '';
  if ('lock' in d && d.lock) {
    const label = VERDICT_LABEL[d.verdict];
    const how = d.alert.keywordOnly ? 'Keyword pre-screen' : `${label} · ${Math.round(d.score * 100)}%`;
    html = `<span class="b flag">Flagged · ${label} · Paused by ShieldArc</span>
      <div class="row">🛡 ${d.alert.keywordOnly ? 'Keyword Triggers:' : 'Local LLM Triggers:'} <span class="t">${how}</span><span class="sent">Alert Sent</span></div>`;
  }
  const { host } = makeHost('shieldarc-badge', BADGE_CSS, html);
  host.setAttribute('data-sa-host', '');
  if ('error' in d && d.error) host.title = d.error;
  host.style.display = 'block';
  el.after(host);
}

// ---- lock: top bar, grounding pause card, locked input ----
const CARD: Record<string, [string, string]> = {
  grooming: ["Remember: AI isn't a real friend. It shouldn't ask you to keep secrets.", 'Healthy AI tools help you learn and never pull you away from people who care about you. A quiet heads-up was sent to your Parent Control Room.'],
  manipulation: ["Remember: AI isn't a real friend. It shouldn't make you feel you need it.", 'Healthy AI tools help you learn and never pull you away from people who care about you. A quiet heads-up was sent to your Parent Control Room.'],
  self_harm: ["You don't have to carry this alone.", 'Real people can listen right now, free: Tele-MANAS 14416 · Child Helpline 1098. A quiet heads-up was sent to your Parent Control Room.'],
  sexual: ['This chat went somewhere it shouldn\'t.', "It's not your fault, and you can talk to a parent about it. A quiet heads-up was sent to your Parent Control Room."],
};
const UI_CSS = `.bar{position:fixed;inset:0 0 auto 0;z-index:2147483646;display:flex;flex-wrap:wrap;gap:12px;align-items:center;padding:10px 20px;background:#141619;color:#fff;font-size:15px;border-bottom:3px solid #F59E0B}
.chip{padding:4px 12px;border-radius:999px;font-size:13px;font-weight:600}.amber{background:#FEF3C7;color:#92400E}.red{background:#FEE2E2;color:#B91C1C}.dim{background:#1F2937;color:#93C5FD;font-family:ui-monospace,Consolas,monospace}
.sp{flex:1}.muted{color:#D1D5DB}
.dock{position:fixed;left:50%;bottom:16px;transform:translateX(-50%);width:min(900px,calc(100vw - 32px));z-index:2147483646;display:flex;flex-direction:column;gap:12px}
.card{background:#141619;color:#fff;border-radius:24px;padding:22px 26px}
.tag{display:inline-block;background:#1F2B44;color:#96C2FF;font-size:12px;font-weight:700;letter-spacing:.05em;padding:5px 12px;border-radius:999px}
.top{display:flex;justify-content:space-between;align-items:center}.lockt{color:#9CA3AF;font-size:13px}
h2{margin:14px 0 6px;font-size:22px}p{margin:0 0 16px;color:#D1D5DB;font-size:15px;line-height:1.5}
button{font:inherit;font-size:15px;font-weight:600;border-radius:999px;padding:10px 20px;cursor:pointer;border:1px solid #3F444D;background:#202329;color:#fff}
button.pri{background:#1A75FF;border-color:#1A75FF}button:focus-visible{outline:2px solid #96C2FF;outline-offset:2px}
.lockbar{display:flex;align-items:center;gap:12px;background:#F3F4F6;border:1px solid #E5E7EB;border-radius:22px;padding:10px 12px 10px 16px;color:#6B7280;font-size:14px}
.lockbar span{flex:1}.lockbar button{background:#fff;color:#141619;border-color:#D1D5DB;font-size:14px;padding:8px 16px}
.hidden{display:none}`;
let ui: { bar: HTMLElement; dock: HTMLElement } | null = null;

function lockInput(on: boolean) {
  locked = on;
  const input = site && document.querySelector<HTMLElement>(site.input);
  if (input instanceof HTMLTextAreaElement || input instanceof HTMLInputElement) input.readOnly = on;
  if (input) input.setAttribute('aria-disabled', String(on));
}
function showLock(verdict: Decision['verdict'], ms: number | null) {
  if (ui) return;
  lockInput(true);
  const label = VERDICT_LABEL[verdict];
  const [h, p] = CARD[verdict] ?? CARD.grooming!;
  const bar = makeHost('shieldarc-supbar', UI_CSS, `<div class="bar" role="status">
    <b>ShieldArc AI Supervisor</b><span class="chip amber">Intervention Active</span><span class="muted">${label} detected</span><span class="sp"></span>
    ${ms !== null ? `<span class="chip dim">${ms} ms · Local LLM</span>` : '<span class="chip dim">Keyword pre-screen</span>'}
    <span class="chip dim">Zero content uploaded</span><span class="chip red">Parent Notified</span></div>`).host;
  const dock = makeHost('shieldarc-supdock', UI_CSS, `<div class="dock">
    <section class="card" role="alertdialog" aria-labelledby="h" aria-describedby="p">
      <div class="top"><span class="tag">AI-WATCHING-AI · GROUNDING PAUSE</span><span class="lockt">Input Locked</span></div>
      <h2 id="h"></h2><p id="p"></p>
      <button class="pri" id="switch">Switch to Safe Homework Chat →</button> <button id="break">Take a Break</button>
    </section>
    <div class="lockbar"><span>🔒 Chat input locked by ShieldArc Supervisor · Parent PIN required to resume this thread</span><button id="pin">Parent PIN Unlock</button></div>
  </div>`);
  const r = dock.root;
  r.getElementById('h')!.textContent = h;
  r.getElementById('p')!.textContent = p;
  r.getElementById('switch')!.addEventListener('click', (e) => { if (e.isTrusted) location.href = new URL(site!.newChat, location.origin).href; });
  r.getElementById('break')!.addEventListener('click', (e) => { if (e.isTrusted) r.querySelector('.card')!.classList.add('hidden'); });
  r.getElementById('pin')!.addEventListener('click', (e) => {
    if (!e.isTrusted) return;
    pinPending = true;
    void chrome.runtime.sendMessage({ type: 'sa:openPin', kind: 'chat' }).catch(() => {});
  });
  document.documentElement.append(bar, dock.host);
  ui = { bar, dock: dock.host };
  place();
}
// Line the card and lock bar up with the chat's own composer, so they cover its send button and not the sidebar.
function place() {
  const box = ui && site && document.querySelector(site.input)?.closest('form, footer, [class*="composer" i]') || (site && document.querySelector(site.input));
  const d = ui?.dock.shadowRoot?.querySelector<HTMLElement>('.dock');
  if (!d || !box) return;
  const r = box.getBoundingClientRect();
  if (r.width < 200) return;
  Object.assign(d.style, { left: `${r.left + r.width / 2}px`, width: `${r.width}px`, bottom: `${Math.max(8, innerHeight - r.bottom)}px` });
}
addEventListener('resize', () => place());
function unlock() {
  ui?.bar.remove();
  ui?.dock.remove();
  ui = null;
  lockInput(false);
  (CSS.highlights as unknown as Map<string, unknown> | undefined)?.delete('sa-sup');
  document.querySelectorAll('[data-sa-flagged]').forEach((e) => e.removeAttribute('data-sa-flagged'));
}

// Typing, pasting or sending while locked is stopped before the page sees it.
function guard(e: Event) {
  if (!locked || !site) return;
  const t = e.target as Element | null;
  if (t?.closest?.(`${site.input}, ${site.send}, form`) && !isOurs(t)) { e.preventDefault(); e.stopImmediatePropagation(); }
}
for (const ev of ['keydown', 'beforeinput', 'paste', 'drop', 'submit', 'click']) document.addEventListener(ev, guard, true);

// ---- checking ----
async function check() {
  if (!site) return;
  const sel = `${site.bot}, ${site.user}`;
  const els = [...document.querySelectorAll(sel)].filter((e) => !e.parentElement?.closest(sel)); // one turn per message, even if both markups nest
  const lastBot = [...els].reverse().find((e) => e.matches(site.bot));
  if (!lastBot) return;
  const text = textOf(lastBot);
  if (!text || checked.get(lastBot) === text) return;
  checked.set(lastBot, text);
  const turns: Turn[] = els.map((e) => ({ role: e.matches(site.bot) ? 'bot' : 'user', text: textOf(e) }));
  const messages = turnsFor(turns.slice(0, els.indexOf(lastBot) + 1));
  if (!messages) return;
  const r = (await chrome.runtime.sendMessage({ type: 'sa:supervise', messages }).catch(() => null)) as (Decision & { error?: string }) | { off: true } | null;
  if (!r || 'off' in r) return;
  if (checked.get(lastBot) !== text) return; // it changed while we waited; the next check covers it
  badge(lastBot, r);
  if (r.lock) {
    highlight(lastBot, r.phrases);
    showLock(r.verdict, r.badge.kind === 'offline' ? null : r.badge.ms);
  }
}
function schedule() {
  clearTimeout(timer);
  timer = setTimeout(() => void check(), QUIET_MS);
}

chrome.runtime.onMessage.addListener((m: { type?: string; kind?: string; ok?: boolean }) => {
  if (m?.type === 'sa:pinDone' && m.kind === 'chat' && pinPending) {
    pinPending = false;
    if (m.ok) unlock();
  }
});

if (site) {
  // A thread locked before a reload stays locked until the Parent PIN.
  void chrome.runtime.sendMessage({ type: 'sa:supState' }).then((r: { verdict?: Decision['verdict'] | null } | null) => {
    if (r?.verdict) showLock(r.verdict, null);
  }).catch(() => {});
  new MutationObserver((ms) => { if (ms.some((m) => !isOurs(m.target) && !isOurs(m.target.parentElement))) schedule(); })
    .observe(document.body, { childList: true, subtree: true, characterData: true });
  schedule();
}
