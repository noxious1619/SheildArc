import { dateKey, type PolicyConfig } from '@shieldarc/shared';
import { buildRules } from './rules';

let chain: Promise<unknown> = Promise.resolve();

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
    await chrome.declarativeNetRequest.updateDynamicRules({
      removeRuleIds: existing.map((r) => r.id),
      addRules: rules as unknown as chrome.declarativeNetRequest.Rule[],
    });
    await chrome.storage.session.set({ dnrRuleCount: rules.length });
    chrome.runtime.sendMessage({ type: 'sa:meta', meta: { policyVersion: p.version, dnrRuleCount: rules.length } }).catch(() => {});
    return rules.length;
  };
  const next = chain.then(run, run);
  chain = next.catch((e) => console.error('[ShieldArc] applyPolicy failed', e));
  return next;
}
