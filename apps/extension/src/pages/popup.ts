// Toolbar popup with the On-Device X-Ray HUD (Task 2.6). Reads what the SW already keeps in chrome.storage;
// a quick toggle opens the Parent PIN window and the backend applies the change (never applied here).
import { dateKey, type PolicyConfig, type SystemState } from '@shieldarc/shared';
import { popupModel, type ImageRow } from '../shared/popupModel';

const $ = (id: string) => document.getElementById(id)!;
const TOGGLES = [
  ['realityLens', 'Reality Lens', 'Dark patterns'],
  ['imageShield', 'Pre-Paint Blur', 'On-device vision'],
  ['chatbotSupervisor', 'AI Chat Guard', 'Bot supervisor'],
  ['antiDoxxing', 'Anti-Doxxing', 'Pre-send PII'],
] as const;
const SHOWN = 5; // Chrome caps a toolbar popup at 600 px tall; newest first
const ICON = { Blurred: '🔒', Held: '⏳', Safe: '✓' } as const; // never a thumbnail: the popup must not show a hidden image

async function render() {
  const [{ policy, usage }, { system, connected, xray }, [tab]] = await Promise.all([
    chrome.storage.local.get(['policy', 'usage']),
    chrome.storage.session.get(['system', 'connected', 'xray']),
    // The browser window's active tab (the toolbar popup itself isn't a window; this also works when opened in one).
    chrome.windows.getLastFocused({ windowTypes: ['normal'] }).then((w) => chrome.tabs.query({ active: true, windowId: w.id })),
  ]);
  if (!policy) { $('statusText').textContent = 'Starting…'; return; }
  const now = new Date();
  const sys = (system as SystemState | undefined) ?? null;
  let host = '';
  try { host = new URL(tab?.url ?? '').hostname; } catch { /* chrome:// pages */ }
  const log = (xray as Record<string, { host: string; rows: ImageRow[] }> | undefined)?.[String(tab?.id)];
  const vm = popupModel({
    policy: policy as PolicyConfig, now, judge: sys?.judgeDemoMode === true, connected: connected === true, system: sys,
    usageToday: (usage as Record<string, Record<string, number>> | undefined)?.[dateKey(now)] ?? {},
    images: log && log.host === host ? log.rows : [],
  });

  $('status').classList.toggle('off', !vm.connected);
  $('statusText').textContent = vm.connected ? 'Local · Protected' : 'Offline · rules still enforced';
  $('preset').textContent = vm.presetLabel;
  $('guards').textContent = `${vm.guardsActive}/${vm.guardsTotal} Guards Active`;
  const st = vm.screenTime;
  $('left').textContent = st ? `${st.leftMin}m` : 'No limit';
  $('timerSite').textContent = st ? st.domain : 'No timed site today';
  $('grant').hidden = !st?.grantMin;
  $('grant').textContent = st?.grantMin ? `+${st.grantMin}m granted` : '';
  $('bar').replaceChildren(...Array.from({ length: 12 }, (_, i) => {
    const b = document.createElement('i');
    if (st && i < Math.round(st.frac * 12)) b.className = 'on';
    return b;
  }));
  $('sync').textContent = vm.syncMs !== null ? `Sync ${vm.syncMs} ms` : '';
  $('sync').title = 'Last policy change, applied in this browser (measured by the backend)';

  $('toggles').replaceChildren(...TOGGLES.map(([id, name, sub]) => {
    const on = vm.toggles[id];
    const b = document.createElement('button');
    b.className = 'tg';
    b.setAttribute('role', 'switch');
    b.setAttribute('aria-checked', String(on));
    b.innerHTML = '<span><b></b><small></small></span><i class="sw" aria-hidden="true"></i>';
    b.querySelector('b')!.textContent = name;
    b.querySelector('small')!.textContent = sub;
    b.addEventListener('click', () => {
      void chrome.runtime.sendMessage({ type: 'sa:openGuardPin', guard: id, on: !on }).catch(() => {});
      window.close();
    });
    return b;
  }));

  $('egress').textContent = vm.egressCount === null ? '—' : String(vm.egressCount);
  $('egressN').textContent = vm.egressCount === null ? 'unknown (backend offline)' : String(vm.egressCount);
  $('avg').textContent = vm.avgMs === null ? '—' : `${vm.avgMs} ms`;
  $('tabTitle').textContent = `Current Tab Inspection (${vm.images.length} image${vm.images.length === 1 ? '' : 's'})`;
  $('images').replaceChildren(...vm.images.slice(0, SHOWN).map((m) => {
    const li = document.createElement('li');
    li.innerHTML = '<span class="ic" aria-hidden="true"></span><span class="nm"><div class="mono"></div><small class="mono"></small></span><span class="b"></span>';
    li.querySelector('.ic')!.textContent = ICON[m.label];
    li.querySelector('.nm div')!.textContent = m.name;
    li.querySelector('small')!.textContent = m.ms ? `${m.ms} ms · NSFWJS` : 'not checked · kept hidden';
    const b = li.querySelector('.b')!;
    b.textContent = m.label;
    b.classList.add(m.label);
    return li;
  }));
  if (vm.images.length > SHOWN) {
    const li = document.createElement('li');
    li.className = 'empty';
    li.textContent = `+${vm.images.length - SHOWN} more checked on this tab`;
    $('images').append(li);
  }
  if (!vm.images.length) {
    const li = document.createElement('li');
    li.className = 'empty';
    li.textContent = host ? `No images checked on ${host} yet.` : 'Open a web page to see its image checks.';
    $('images').append(li);
  }
}

$('dash').addEventListener('click', () => { void chrome.tabs.create({ url: 'http://localhost:3000' }); window.close(); });
chrome.storage.onChanged.addListener(() => void render());
void render();
