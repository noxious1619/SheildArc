import { clonePreset, policyConfigSchema, type PolicyConfig } from '@shieldarc/shared';

/** Fail closed: with no valid cache the Kid preset is enforced, even on first install offline. */
export async function getCachedPolicy(): Promise<PolicyConfig> {
  const { policy } = await chrome.storage.local.get('policy');
  const r = policyConfigSchema.safeParse(policy);
  return r.success ? r.data : { ...clonePreset('kid'), version: 0, updatedAt: new Date(0).toISOString() };
}

/**
 * Stores and applies a server policy. Within one connection an older version is ignored.
 * The first policy after a (re)connect is authoritative, so a reset backend DB can't strand a stale cache.
 */
export async function onServerPolicy(
  p: PolicyConfig,
  apply: (p: PolicyConfig) => Promise<void>,
  opts: { fresh: boolean },
): Promise<boolean> {
  const parsed = policyConfigSchema.safeParse(p);
  if (!parsed.success) return false;
  p = parsed.data;
  if (!opts.fresh && p.version < (await getCachedPolicy()).version) return false;
  await chrome.storage.local.set({ policy: p });
  await apply(p);
  return true;
}
