// Reality Lens (Task 6.4, Screen 3): the page's visible text goes to the local LLM (through the SW, to the local
// backend only); each dark pattern it names is anchored on the page's own words (D17) with a numbered marker and a
// callout. Highlights use the CSS Custom Highlight API, so the page's DOM is never changed.
import { DARK_PATTERN_LABELS, REALITY_LENS_MAX_TEXT, type RealityLensFinding } from '@shieldarc/shared';
import { anchoredFindings } from '../shared/realityLens';

type Reply = { findings: RealityLensFinding[]; ms: number } | { offline: true } | { error: string } | null;
const OURS = /^SHIELDARC-/;
const SKIP = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'SVG', 'TEXTAREA', 'INPUT', 'SELECT']);

/** Visible text nodes in page order, up to the backend's 4000-character limit. */
function collect(): { nodes: Text[]; texts: string[] } {
  const nodes: Text[] = [], texts: string[] = [];
  let total = 0;
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
    acceptNode(n) {
      const el = n.parentElement;
      if (!el || !n.textContent?.trim()) return NodeFilter.FILTER_REJECT;
      for (let e: Element | null = el; e; e = e.parentElement) if (SKIP.has(e.tagName) || OURS.test(e.tagName)) return NodeFilter.FILTER_REJECT;
      const r = el.getBoundingClientRect();
      return r.width && r.height && getComputedStyle(el).visibility !== 'hidden' ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
    },
  });
  for (let n = w.nextNode() as Text | null; n; n = w.nextNode() as Text | null) {
    const t = n.textContent!;
    if (total + t.length + 1 > REALITY_LENS_MAX_TEXT) break;
    nodes.push(n); texts.push(t + ' '); total += t.length + 1; // a space so words from separate blocks don't run together
  }
  return { nodes, texts };
}

// ---- UI ----
const CSS = `:host{all:initial}*{box-sizing:border-box;font-family:'Plus Jakarta Sans',system-ui,sans-serif}
.chip{position:fixed;top:14px;right:16px;z-index:2147483646;display:flex;align-items:center;gap:8px;background:#141619;color:#fff;border-radius:16px;padding:8px 10px 8px 14px;font-size:13px;box-shadow:0 8px 24px rgba(0,0,0,.25)}
.pill{padding:3px 10px;border-radius:999px;font-weight:600}.on{background:#1A75FF}.n{background:#1F2937;color:#96C2FF}.ok{background:#DCFCE7;color:#15803D}.off{background:#FEF3C7;color:#92400E}
.dot{width:7px;height:7px;border-radius:50%;background:#22C55E}
button{font:inherit;cursor:pointer}.again{border:1px solid #374151;background:none;color:#CBD5E1;border-radius:999px;padding:3px 10px;font-size:12px}
.panel{position:fixed;right:16px;top:64px;z-index:2147483646;width:min(360px,calc(100vw - 32px));max-height:calc(100vh - 90px);overflow:auto;display:flex;flex-direction:column;gap:10px}
.card{background:#141619;color:#E5E7EB;border-radius:18px;padding:14px 16px;box-shadow:0 8px 24px rgba(0,0,0,.25);border:0;text-align:left;width:100%}
.hd{display:flex;align-items:center;gap:8px;margin-bottom:6px}.num{width:24px;height:24px;border-radius:50%;display:grid;place-items:center;font-weight:700;font-size:13px;color:#fff}
.lab{font-size:11.5px;font-weight:700;letter-spacing:.05em;padding:3px 10px;border-radius:999px}
.card p{margin:0;font-size:14px;line-height:1.45}.ms{font:12px ui-monospace,Consolas,monospace;color:#9CA3AF}
button:focus-visible{outline:2px solid #96C2FF;outline-offset:2px}`;
const COLORS = ['#1A75FF', '#F59E0B', '#EF4444', '#8B5CF6', '#10B981'];
const LAB_BG = ['#1E3A8A', '#FEF3C7', '#FEE2E2', '#EDE9FE', '#DCFCE7'], LAB_FG = ['#BFDBFE', '#92400E', '#B91C1C', '#5B21B6', '#065F46'];

const host = document.createElement('shieldarc-lens');
const root = host.attachShadow({ mode: 'open' });
root.innerHTML = `<style>${CSS}</style><div class="chip" role="status"><span class="dot"></span><b>ShieldArc</b><span class="pill on">Reality Lens: ON</span><span class="pill n" id="state">Checking…</span><button class="again" id="again" hidden>Check again</button></div><div class="panel" id="panel" aria-label="Reality Lens callouts"></div>`;
const marks = document.createElement('shieldarc-lens-marks'); // numbered markers, positioned over the page
const mroot = marks.attachShadow({ mode: 'open' });
const $ = (id: string) => root.getElementById(id)!;
let placed: { range: Range; el: HTMLElement }[] = [];

const hlStyle = document.createElement('style');
hlStyle.textContent = '::highlight(sa-lens){background:rgba(245,158,11,.22);text-decoration:underline 2px dashed #F59E0B}';

function place() {
  for (const p of placed) {
    const rs = p.range.getClientRects(), r = rs[rs.length - 1]; // just after the phrase's last line, like a footnote mark
    if (!r) { p.el.style.display = 'none'; continue; }
    Object.assign(p.el.style, { display: 'grid', left: `${r.right + scrollX + 2}px`, top: `${r.top + scrollY - 7}px` });
  }
}

function clear() {
  CSS_HL()?.delete('sa-lens');
  mroot.replaceChildren();
  $('panel').replaceChildren();
  placed = [];
}
const CSS_HL = () => (globalThis.CSS as unknown as { highlights?: Map<string, unknown> }).highlights;

async function check() {
  clear();
  $('state').textContent = 'Checking…';
  $('state').className = 'pill n';
  ($('again') as HTMLButtonElement).hidden = true;
  const { nodes, texts } = collect();
  const text = texts.join('').trim();
  if (!text) { $('state').textContent = 'No text to check'; return; }
  const r: Reply = await chrome.runtime.sendMessage({ type: 'sa:realityLens', text: texts.join('').slice(0, REALITY_LENS_MAX_TEXT) }).catch(() => null);
  ($('again') as HTMLButtonElement).hidden = false;
  if (!r || 'error' in r) { $('state').textContent = r?.error === 'off' ? 'Off' : `Couldn't check${r ? `: ${r.error}` : ''}`; $('state').className = 'pill off'; return; }
  if ('offline' in r) { $('state').textContent = 'Local AI Engine Offline'; $('state').className = 'pill off'; return; }
  // Anchor on the text that was sent (a ticking clock may have changed since), clamped to the live nodes.
  const found = anchoredFindings(texts, r.findings);
  if (!found.length) { $('state').textContent = `✓ No Dark Patterns · ${r.ms} ms Local LLM`; $('state').className = 'pill ok'; return; }
  const ranges: Range[] = [], shown: RealityLensFinding['pattern'][] = [];
  found.forEach((f) => {
    let i: number;
    const range = document.createRange();
    let [sn, so] = f.at.start, [en, eo] = f.at.end;
    // A live part of the phrase (a ticking clock) may have been replaced since: keep the part still on the page.
    while (sn <= en && !nodes[sn]!.isConnected) [sn, so] = [sn + 1, 0];
    while (en >= sn && !nodes[en]!.isConnected) { en--; eo = en >= 0 ? nodes[en]!.length : 0; }
    if (sn > en) return;
    try {
      range.setStart(nodes[sn]!, Math.min(so, nodes[sn]!.length));
      range.setEnd(nodes[en]!, Math.min(eo, nodes[en]!.length));
    } catch { return; }
    if (!range.toString().trim()) return;
    ranges.push(range);
    shown.push(f.pattern);
    i = ranges.length - 1;
    const c = i % COLORS.length;
    const m = document.createElement('span');
    m.setAttribute('aria-hidden', 'true');
    m.textContent = String(i + 1);
    m.style.cssText = `position:absolute;z-index:2147483645;width:18px;height:18px;border-radius:50%;place-items:center;font:700 11px system-ui,sans-serif;color:#fff;background:${COLORS[c]};box-shadow:0 0 0 2px #fff;pointer-events:none`;
    mroot.append(m);
    placed.push({ range, el: m });
    const card = document.createElement('button');
    card.className = 'card';
    card.innerHTML = '<div class="hd"><span class="num"></span><span class="lab"></span></div><p></p>';
    (card.querySelector('.num') as HTMLElement).style.background = COLORS[c]!;
    (card.querySelector('.num') as HTMLElement).textContent = String(i + 1);
    const lab = card.querySelector('.lab') as HTMLElement;
    lab.textContent = `REALITY LENS · ${DARK_PATTERN_LABELS[f.pattern].toUpperCase()}`;
    Object.assign(lab.style, { background: LAB_BG[c], color: LAB_FG[c] });
    card.querySelector('p')!.textContent = f.explain;
    card.addEventListener('click', () => range.startContainer.parentElement?.scrollIntoView({ block: 'center', behavior: 'smooth' }));
    $('panel').append(card);
  });
  const hl = CSS_HL();
  const Highlight = (globalThis as unknown as { Highlight?: new (...r: Range[]) => unknown }).Highlight;
  if (hl && Highlight) hl.set('sa-lens', new Highlight(...ranges));
  place();
  $('state').textContent = ranges.length ? `${ranges.length} found · ${r.ms} ms Local LLM` : `✓ No Dark Patterns · ${r.ms} ms Local LLM`;
  if (!ranges.length) { $('state').className = 'pill ok'; return; }
  void chrome.runtime.sendMessage({ type: 'sa:lensAlert', patterns: shown }).catch(() => {});
}

document.documentElement.append(hlStyle, host, marks);
marks.style.cssText = 'position:absolute;left:0;top:0;width:0;height:0;';
addEventListener('resize', place);
addEventListener('scroll', place, { passive: true });
$('again').addEventListener('click', (e) => { if (e.isTrusted) void check(); });
// Let the page settle first (late content, fonts), then check once.
setTimeout(() => void check(), 1200);
