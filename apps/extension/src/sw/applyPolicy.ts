import { dateKey, type PolicyConfig } from '@shieldarc/shared';
import { syncBlurScript } from './blur';
import { syncSelfHarmScript } from './selfHarm';
import { syncLookalikeScript } from './lookalike';
import { syncSupervisorScript } from './supervisor';
import { syncDoxxingScript } from './doxxing';
import { syncRealityLensScript } from './realityLens';
import { buildRules, nextGrantExpiry, redirectFor } from './rules';
import { timerMatches } from './usage';

let chain: Promise<unknown> = Promise.resolve();
let expiryTimer: ReturnType<typeof setTimeout> | undefined;

/** Replaces all dynamic DNR rules with buildRules(policy). Calls are serialized so rule ids never collide. */
export function applyPolicy(p: PolicyConfig): Promise<number> {
  const run = async () => {
    const now = new Date();
    const { usage } = await chrome.storage.local.get('usage');
    const { system } = await chrome.storage.session.get('system');
    const rules = buildRules(p, {
      now,
      usage: (usage as Record<string, Record<string, number>> | undefined)?.[dateKey(now)] ?? {},
      judge: (system as { judgeDemoMode?: boolean } | undefined)?.judgeDemoMode === true,
    }, chrome.runtime.getURL('').replace(/\/$/, ''));
    const existing = await chrome.declarativeNetRequest.getDynamicRules();
    // The bedtime catch-all goes in its own call: updateDynamicRules is atomic, so if Chrome ever rejected it,
    // it must not take the site blocks down with it (fail closed).
    const isCatchAll = (r: (typeof rules)[number]) => !r.condition.requestDomains && r.action.type === 'redirect';
    await chrome.declarativeNetRequest.updateDynamicRules({
      removeRuleIds: existing.map((r) => r.id),
      addRules: rules.filter((r) => !isCatchAll(r)) as unknown as chrome.declarativeNetRequest.Rule[],
    });
    await chrome.declarativeNetRequest.updateDynamicRules({ addRules: rules.filter(isCatchAll) as unknown as chrome.declarativeNetRequest.Rule[] })
      .catch((e) => console.error('[ShieldArc] bedtime rule rejected', e));
    const count = (await chrome.declarativeNetRequest.getDynamicRules()).length;
    await chrome.storage.session.set({ dnrRuleCount: count });
    // DNR only catches new navigations: move tabs that are already open on a now-blocked site,
    // and send block pages whose site is no longer blocked back to it (unblock, bedtime over, stale policy replaced).
    const blockPage = chrome.runtime.getURL('blocked.html');
    for (const t of await chrome.tabs.query({})) {
      if (!t.id || !t.url) continue;
      const original = t.url.startsWith(blockPage) ? new URL(t.url).hash.slice(1) : '';
      const to = original ? (/^https?:\/\//.test(original) && !redirectFor(original, rules) ? original : null) : redirectFor(t.url, rules);
      if (to) void chrome.tabs.update(t.id, { url: to });
    }
    // Rebuild the moment a grant runs out. shortcut: a sleeping SW wakes on the 1-minute alarm instead (≤ 60 s late outside Judge Mode).
    clearTimeout(expiryTimer);
    const exp = nextGrantExpiry(p, now);
    if (exp !== null) expiryTimer = setTimeout(() => void applyPolicy(p), exp - Date.now() + 50);
    await syncTimerScript(timerMatches(p));
    await syncBlurScript(p.guards.imageShield).catch((e) => console.error('[ShieldArc] blur script sync failed', e));
    await syncSelfHarmScript(p.guards.selfHarmShield).catch((e) => console.error('[ShieldArc] self-harm script sync failed', e));
    await syncLookalikeScript(p.guards.lookalikeShield).catch((e) => console.error('[ShieldArc] lookalike script sync failed', e));
    await syncSupervisorScript(p.guards.chatbotSupervisor).catch((e) => console.error('[ShieldArc] supervisor script sync failed', e));
    await syncDoxxingScript(p.guards.antiDoxxing).catch((e) => console.error('[ShieldArc] anti-doxxing script sync failed', e));
    await syncRealityLensScript(p.guards.realityLens).catch((e) => console.error('[ShieldArc] reality lens script sync failed', e));
    chrome.runtime.sendMessage({ type: 'sa:meta', meta: { policyVersion: p.version, dnrRuleCount: count } }).catch(() => {});
    return count;
  };
  const next = chain.then(run, run);
  chain = next.catch((e) => console.error('[ShieldArc] applyPolicy failed', e));
  return next;
}

/** Registers the countdown/overlay content script on every timed domain; re-registers only when the list changes. */
async function syncTimerScript(matches: string[]) {
  const key = matches.join(' ');
  const { timerMatchesKey } = await chrome.storage.session.get('timerMatchesKey');
  if (timerMatchesKey === key) return;
  const existing = await chrome.scripting.getRegisteredContentScripts({ ids: ['timer'] });
  if (existing.length) await chrome.scripting.unregisterContentScripts({ ids: ['timer'] });
  if (matches.length) {
    await chrome.scripting.registerContentScripts([{ id: 'timer', matches, js: ['timer.js'], runAt: 'document_idle', persistAcrossSessions: true }]);
  }
  await chrome.storage.session.set({ timerMatchesKey: key });
}
