import { clientMsgSchema, type ClientMsg, type ServerMsg } from '@shieldarc/shared';
import type { DatabaseSync } from 'node:sqlite';
import type { WebSocket } from 'ws';
import { addAlert } from './alertsStore';
import { createRequest } from './permissions';
import { getPolicy } from './policyStore';
import { getState, setSync } from './system';
import { recordHeartbeat } from './tamper';
import { saveUsage } from './usageStore';

export interface Hub {
  add(socket: WebSocket): void;
  broadcast(msg: ServerMsg): void;
  broadcastPolicy(): void;
  broadcastSystem(): void;
  /** For the dashboard screens (5.3/5.5). Not part of `SystemState`: that would be a contract change. */
  lastHeartbeat(): { at: number; policyVersion: number; dnrRuleCount: number } | null;
}

export function createHub(db: DatabaseSync, now: () => number): Hub {
  const clients = new Map<WebSocket, { kind?: 'extension' | 'dashboard' }>();
  let beat: ReturnType<Hub['lastHeartbeat']> = null;
  // When each policy version went out, and the newest version the extension has already confirmed.
  const writtenAt = new Map<number, number>();
  let ackedVersion = 0;

  const send = (s: WebSocket, m: ServerMsg) => { if (s.readyState === 1) s.send(JSON.stringify(m)); };
  const broadcast = (m: ServerMsg) => { for (const s of clients.keys()) send(s, m); };
  const policyMsg = (): ServerMsg => ({ type: 'policy', policy: getPolicy(db) });
  /** Remembers when a version was written (first broadcast), for the sync time. Keeps the last 20 only. */
  const noteWritten = () => {
    const v = getPolicy(db).version;
    if (!writtenAt.has(v)) writtenAt.set(v, now());
    for (const old of [...writtenAt.keys()].slice(0, -20)) writtenAt.delete(old);
  };
  /**
   * The first heartbeat that carries the newest version is the extension's proof it applied it:
   * measure from the write, store it, broadcast `system` once. Further heartbeats change nothing.
   */
  const noteApplied = (b: { at: number; policyVersion: number; dnrRuleCount: number }) => {
    const latest = getPolicy(db).version;
    if (b.policyVersion < latest || ackedVersion >= latest) return;
    ackedVersion = latest;
    const wrote = writtenAt.get(latest);
    setSync({ appliedVersion: latest, syncMs: wrote === undefined ? null : Math.max(0, Math.round(b.at - wrote)), dnrRuleCount: b.dnrRuleCount, at: new Date(b.at).toISOString() });
    broadcast(systemMsg());
  };
  const systemMsg = (): ServerMsg => ({ type: 'system', state: getState(now()) });

  /** A queued alert keeps the time it happened, unless that is junk or in the future. */
  const queuedTime = (queuedAt?: string) => {
    const t = queuedAt === undefined ? NaN : Date.parse(queuedAt);
    return Number.isFinite(t) && t <= now() ? new Date(t).toISOString() : undefined;
  };

  function handle(s: WebSocket, msg: ClientMsg): void {
    const client = clients.get(s)!;
    switch (msg.type) {
      case 'hello':
        client.kind = msg.client;
        send(s, policyMsg());
        send(s, systemMsg());
        return;
      case 'heartbeat':
        if (client.kind !== 'extension') return; // only the extension can prove the extension is alive
        beat = { at: now(), policyVersion: msg.policyVersion, dnrRuleCount: msg.dnrRuleCount };
        recordHeartbeat(beat.at);
        noteApplied(beat);
        return;
      case 'alert':
        addAlert(db, msg.alert, { at: queuedTime(msg.queuedAt) }); // broadcast by the alert listener
        return;
      case 'usage':
        saveUsage(db, msg.domain, msg.dateKey, msg.seconds);
        return;
      case 'askPermission': {
        const { type: _type, ...ask } = msg;
        broadcast({ type: 'permissionRequest', request: createRequest(db, ask, now()) });
        return;
      }
    }
  }

  return {
    add(socket) {
      clients.set(socket, {});
      socket.on('message', (data) => {
        let json: unknown;
        try { json = JSON.parse(String(data)); } catch { return; }
        const r = clientMsgSchema.safeParse(json);
        if (!r.success) return;
        try { handle(socket, r.data); } catch (e) { console.error(`ws ${r.data.type} failed:`, e); }
      });
      socket.on('error', () => {}); // e.g. over maxPayload; a close follows
      socket.on('close', () => clients.delete(socket));
    },
    broadcast,
    broadcastPolicy: () => { noteWritten(); broadcast(policyMsg()); },
    broadcastSystem: () => broadcast(systemMsg()),
    lastHeartbeat: () => beat,
  };
}
