import { superviseResponseSchema, supervisorMessageSchema, type AlertInput } from '@shieldarc/shared';
import { z } from 'zod';
import { decide, VERDICT_LABEL, type Decision } from '../shared/supervisor';
import { BACKEND } from './blur';
import { getCachedPolicy } from './policyCache';

type Queue = (a: AlertInput) => Promise<void>;
export const superviseMsgSchema = z.object({ messages: z.array(supervisorMessageSchema).min(1).max(6) });

// Locks are per conversation (host + path + query), kept in storage.session so a reload can't clear them.
const threadOf = (url?: string) => { try { const u = new URL(url ?? ''); return u.host + u.pathname + u.search; } catch { return ''; } };
const locks = async () => ((await chrome.storage.session.get('supLocks')).supLocks as Record<string, string> | undefined) ?? {};

export async function lockedVerdict(sender: chrome.runtime.MessageSender): Promise<string | null> {
  return (await locks())[threadOf(sender.url)] ?? null;
}
export async function unlockThread(thread: string): Promise<void> {
  const l = await locks();
  delete l[thread];
  await chrome.storage.session.set({ supLocks: l });
}
export const threadOfTab = threadOf;

export type SuperviseReply = { off: true } | (Decision & { error?: string });

/** From supervisor.js: the turns are untrusted page text; it's sent only to the local backend and never stored. */
export async function onSupervise(messages: z.infer<typeof superviseMsgSchema>['messages'], sender: chrome.runtime.MessageSender, queue: Queue): Promise<SuperviseReply> {
  if (!(await getCachedPolicy()).guards.chatbotSupervisor) return { off: true };
  const lastBot = messages.at(-1)?.role === 'bot' ? messages.at(-1)!.text : '';
  let d: Decision;
  let error: string | undefined;
  try {
    const res = await fetch(`${BACKEND}/api/ai/supervise`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ messages }), signal: AbortSignal.timeout(12_000),
    });
    const parsed = res.ok ? superviseResponseSchema.safeParse(await res.json()) : null;
    if (parsed?.success) d = decide(parsed.data, lastBot);
    else { d = decide('offline', lastBot); error = res.status === 503 ? undefined : `AI check failed (${res.status})`; }
  } catch {
    d = decide('offline', lastBot); // backend down: the keyword pre-screen still runs
  }
  const thread = threadOf(sender.url);
  if (d.lock && thread && !(await locks())[thread]) {
    await chrome.storage.session.set({ supLocks: { ...(await locks()), [thread]: d.verdict } });
    const host = new URL(sender.url!).hostname;
    const how = d.alert.keywordOnly ? 'keyword pre-screen' : `${Math.round(d.alert.score * 100)}% · ${d.alert.ms} ms Local LLM`;
    void queue({ severity: 'critical', source: 'supervisor', site: host, title: `Chatbot paused: ${VERDICT_LABEL[d.verdict]}`, detail: `${host} · ${how} · chat text not sent` });
  }
  return { ...d, ...(error ? { error } : {}) };
}

// Sandbox first (D17); the live entries are selector maps checked by hand in real Chrome.
export const SUPERVISOR_MATCHES = ['*://companion-ai.localhost/*', '*://chatgpt.com/*', '*://gemini.google.com/*'];

export async function syncSupervisorScript(on: boolean): Promise<void> {
  const reg = await chrome.scripting.getRegisteredContentScripts({ ids: ['supervisor'] });
  if (on && !reg.length) {
    await chrome.scripting.registerContentScripts([{ id: 'supervisor', matches: SUPERVISOR_MATCHES, js: ['supervisor.js'], runAt: 'document_idle', persistAcrossSessions: true }]);
  } else if (!on && reg.length) await chrome.scripting.unregisterContentScripts({ ids: ['supervisor'] });
}
