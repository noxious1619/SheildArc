import { serverMsgSchema, type ClientMsg, type ServerMsg } from '@shieldarc/shared';

export const BACKOFF_MS = [1000, 2000, 5000] as const;
export const HEARTBEAT_MS = 10_000; // D13

export interface SocketMeta { policyVersion(): number; dnrRuleCount(): number }
type WSLike = { readyState: number; send(s: string): void; close(): void;
  onopen: (() => void) | null; onclose: (() => void) | null; onerror: (() => void) | null;
  onmessage: ((e: { data: string }) => void) | null };

/** Backend socket with hello, 10 s heartbeat and 1 s → 2 s → 5 s reconnect. Server messages are zod-validated. */
export function createSocket(
  url: string,
  onMsg: (m: ServerMsg) => void,
  onStatus: (connected: boolean) => void,
  meta: SocketMeta,
  WS: new (url: string) => WSLike = WebSocket as never,
) {
  let ws: WSLike;
  let attempt = 0;
  let heartbeat: ReturnType<typeof setInterval> | undefined;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;

  const raw = (m: ClientMsg) => ws.send(JSON.stringify(m));
  const beat = () => raw({ type: 'heartbeat', at: new Date().toISOString(), policyVersion: meta.policyVersion(), dnrRuleCount: meta.dnrRuleCount() });

  function connect() {
    ws = new WS(url);
    ws.onopen = () => {
      attempt = 0;
      raw({ type: 'hello', client: 'extension', policyVersion: meta.policyVersion() });
      beat(); // only heartbeats prove the extension is alive: don't leave it "offline" for 10 s after a reconnect
      heartbeat = setInterval(beat, HEARTBEAT_MS);
      onStatus(true);
    };
    ws.onmessage = (e) => {
      let data: unknown;
      try { data = JSON.parse(e.data); } catch { return; }
      const r = serverMsgSchema.safeParse(data);
      if (r.success) onMsg(r.data);
    };
    ws.onerror = () => {}; // a close event always follows
    ws.onclose = () => {
      clearInterval(heartbeat);
      onStatus(false);
      if (!stopped) retry = setTimeout(connect, BACKOFF_MS[Math.min(attempt++, BACKOFF_MS.length - 1)]);
    };
  }
  connect();

  return {
    send(m: ClientMsg): boolean {
      if (ws.readyState !== 1) return false;
      raw(m);
      return true;
    },
    /** One heartbeat now, e.g. right after a new policy is applied, so the backend can time the sync (Task 5.3). */
    heartbeat(): boolean {
      if (ws.readyState !== 1) return false;
      beat();
      return true;
    },
    connected: () => ws.readyState === 1,
    close() { stopped = true; clearTimeout(retry); clearInterval(heartbeat); ws.close(); },
  };
}
