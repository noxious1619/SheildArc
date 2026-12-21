import {
  alertSchema, arcadeProfileSchema, arcadeSnapshotSchema, permissionRequestSchema, trustTrapPostResponseSchema, policyConfigSchema, policyPatchSchema, systemStateSchema,
  type AlertInput, type PermissionReason, type PolicyConfig, type PolicyPatch, type PresetId, type Severity, type AlertSource,
  type RuleBarResult, type TrustTrapResult,
} from '@shieldarc/shared';
import { z } from 'zod';

/** Every call returns a value, never throws: a down backend is `{ ok: false, status: 0, error: 'offline' }`. */
export type ApiError = { ok: false; status: number; error: string };
export type Result<T> = { ok: true; data: T } | ApiError;
export type PinResult =
  | { ok: true; token: string; expiresAt: string }
  | { ok: false; status: 401; attemptsLeft: number }
  | { ok: false; status: 429; lockedUntil: string }
  | ApiError;

const ledgerEntrySchema = z.object({
  seq: z.number().int(), at: z.string(), kind: z.string(), summary: z.string(),
  data: z.unknown().optional(), prevHash: z.string(), hash: z.string(),
});
const verifySchema = z.union([z.object({ ok: z.literal(true), count: z.number().int() }), z.object({ ok: z.literal(false), brokenAt: z.number().int() })]);
const usageSchema = z.array(z.object({ domain: z.string(), seconds: z.number() }));
const ruleBarSchema = z.object({
  patch: policyPatchSchema, summary: z.array(z.string()), unsupported: z.array(z.string()), warnings: z.array(z.string()), ms: z.number(),
});
const msSchema = z.object({ ms: z.number() });

export type LedgerEntry = z.infer<typeof ledgerEntrySchema>;
export type LedgerVerify = z.infer<typeof verifySchema>;
export type RuleBarProposal = RuleBarResult & { ms: number };
export interface AlertFilter { severity?: Severity; source?: AlertSource; q?: string; limit?: number }

export interface ApiOptions {
  baseUrl: string;
  fetch: typeof fetch;
  /** Called when a protected route says 401, or when there is no token to send. The app clears the token and goes to /unlock. */
  onUnauthorized: () => void;
}

export const ARCADE_TIMEOUT_MS = 3000;

export function createApi({ baseUrl, fetch: doFetch, onUnauthorized }: ApiOptions) {
  async function raw(path: string, method: string, body: unknown, token?: string, timeoutMs?: number): Promise<{ status: number; json: unknown } | null> {
    try {
      const res = await doFetch(`${baseUrl}${path}`, {
        method,
        headers: { ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}) },
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
        ...(timeoutMs ? { signal: AbortSignal.timeout(timeoutMs) } : {}),
      });
      return { status: res.status, json: await res.json().catch(() => null) };
    } catch {
      return null; // connection refused or timed out: the backend is down
    }
  }
  const errorOf = (json: unknown, status: number) =>
    typeof (json as { error?: unknown } | null)?.error === 'string' ? (json as { error: string }).error : `HTTP ${status}`;

  /** `locked`: needs the PIN token. No token (or an expired one) means nothing is sent. */
  async function call<T>(path: string, o: { method?: string; body?: unknown; token?: string | null; locked?: boolean; timeoutMs?: number; schema: z.ZodType<T> }): Promise<Result<T>> {
    if (o.locked && !o.token) {
      onUnauthorized();
      return { ok: false, status: 401, error: 'not signed in' };
    }
    const r = await raw(path, o.method ?? 'GET', o.body, o.token ?? undefined, o.timeoutMs);
    if (!r) return { ok: false, status: 0, error: 'offline' };
    if (r.status < 200 || r.status >= 300) {
      if (r.status === 401 && o.locked) onUnauthorized();
      return { ok: false, status: r.status, error: errorOf(r.json, r.status) };
    }
    const parsed = o.schema.safeParse(r.json);
    return parsed.success ? { ok: true, data: parsed.data } : { ok: false, status: r.status, error: 'unexpected response' };
  }

  const query = (params: Record<string, string | number | undefined>) => {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== '') q.append(k, String(v));
    const s = q.toString();
    return s ? `?${s}` : '';
  };
  const post = <T>(path: string, body: unknown, token: string | null, schema: z.ZodType<T>) => call(path, { method: 'POST', body, token, locked: true, schema });

  return {
    getPolicy: () => call('/api/policy', { schema: policyConfigSchema }),
    applyPreset: (preset: PresetId, token: string | null) => post('/api/policy/preset', { preset }, token, policyConfigSchema),
    patchPolicy: (patch: PolicyPatch, token: string | null): Promise<Result<PolicyConfig>> =>
      call('/api/policy', { method: 'PATCH', body: patch, token, locked: true, schema: policyConfigSchema }),

    /** The +5m button: one grant of its own, so it cannot race an approval the way a PATCH of the grants list would. */
    grantTime: (domain: string, extraMin: number, token: string | null) => post('/api/policy/grant', { domain, extraMin }, token, policyConfigSchema),

    /** 200 → the token; 401 → `attemptsLeft`; 429 → `lockedUntil`. A wrong PIN is not "unauthorized": it never calls `onUnauthorized`. */
    async pinLogin(pin: string): Promise<PinResult> {
      const r = await raw('/api/auth/pin', 'POST', { pin });
      if (!r) return { ok: false, status: 0, error: 'offline' };
      const j = r.json as { token?: unknown; expiresAt?: unknown; attemptsLeft?: unknown; lockedUntil?: unknown } | null;
      if (r.status === 200 && typeof j?.token === 'string' && typeof j.expiresAt === 'string') return { ok: true, token: j.token, expiresAt: j.expiresAt };
      if (r.status === 401 && typeof j?.attemptsLeft === 'number') return { ok: false, status: 401, attemptsLeft: j.attemptsLeft };
      if (r.status === 429 && typeof j?.lockedUntil === 'string') return { ok: false, status: 429, lockedUntil: j.lockedUntil };
      return { ok: false, status: r.status, error: errorOf(r.json, r.status) };
    },

    listAlerts: (f: AlertFilter = {}) => call(`/api/alerts${query({ severity: f.severity, source: f.source, q: f.q, limit: f.limit })}`, { schema: z.array(alertSchema) }),
    getLedger: () => call('/api/ledger', { schema: z.array(ledgerEntrySchema) }),
    verifyLedger: () => call('/api/ledger/verify', { schema: verifySchema }),
    /** A link, not a fetch: the browser downloads it (Content-Disposition: attachment). */
    exportLedgerUrl: () => `${baseUrl}/api/ledger/export`,

    listPermissions: (status?: 'pending' | 'approved' | 'denied') => call(`/api/permissions${query({ status })}`, { schema: z.array(permissionRequestSchema) }),
    /** The child's "ask for more time" (also the arcade's +10 min). No token. */
    askPermission: (ask: { domain: string; reason: PermissionReason; note?: string }) =>
      call('/api/permissions', { method: 'POST', body: ask, schema: permissionRequestSchema }),
    decidePermission: (id: string, approved: boolean, extraMin: number, token: string | null) =>
      post(`/api/permissions/${encodeURIComponent(id)}/decision`, { approved, extraMin }, token, permissionRequestSchema),

    getState: () => call('/api/system/state', { schema: systemStateSchema }),
    setGracefulPause: (minutes: number, reason: string, token: string | null) => post('/api/system/graceful-pause', { minutes, reason }, token, systemStateSchema),
    setDevMode: (enabled: boolean, token: string | null) => post('/api/system/dev-mode', { enabled }, token, systemStateSchema),
    setJudgeDemo: (enabled: boolean, token: string | null) => post('/api/system/judge-demo', { enabled }, token, systemStateSchema),
    resetDemo: (token: string | null) => post('/api/system/reset-demo', {}, token, msSchema),
    getUsage: (dateKey?: string) => call(`/api/usage${query({ dateKey })}`, { schema: usageSchema }),

    // The Safety Arcade (child-facing, no token: spec 03 §5.3). A backend that hangs for 3 s counts as offline.
    getArcadeSnapshot: () => call('/api/arcade/trust-trap', { timeoutMs: ARCADE_TIMEOUT_MS, schema: arcadeSnapshotSchema }),
    getArcadeProfile: () => call('/api/arcade/profile', { timeoutMs: ARCADE_TIMEOUT_MS, schema: arcadeProfileSchema }),
    postTrustTrapResult: (r: TrustTrapResult) =>
      call('/api/arcade/trust-trap/result', { method: 'POST', body: r, timeoutMs: ARCADE_TIMEOUT_MS, schema: trustTrapPostResponseSchema }),

    /** 503 `Local AI Engine Offline`, 504 `timeout` and 502 `invalid` come back as `{ ok: false, status, error }`. Never applies anything. */
    ruleBar: (text: string, token: string | null): Promise<Result<RuleBarProposal>> => post('/api/ai/rule-bar', { text }, token, ruleBarSchema),
  };
}

export type Api = ReturnType<typeof createApi>;
export type { AlertInput };
