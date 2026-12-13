import { clientMsgSchema, type ClientMsg, type ServerMsg } from '@shieldarc/shared';
import type { DatabaseSync } from 'node:sqlite';
import type { WebSocket } from 'ws';
import { addAlert } from './alertsStore';
import { createRequest } from './permissions';
import { getPolicy } from './policyStore';
import { getState } from './system';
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

  const send = (s: WebSocket, m: ServerMsg) => { if (s.readyState === 1) s.send(JSON.stringify(m)); };
  const broadcast = (m: ServerMsg) => { for (const s of clients.keys()) send(s, m); };
  const policyMsg = (): ServerMsg => ({ type: 'policy', policy: getPolicy(db) });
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
    broadcastPolicy: () => broadcast(policyMsg()),
    broadcastSystem: () => broadcast(systemMsg()),
    lastHeartbeat: () => beat,
  };
}
