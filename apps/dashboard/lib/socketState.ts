import {
  serverMsgSchema,
  type Alert, type ArcadeProfile, type ArcadeSnapshot, type TrustTrapState, type PermissionRequest, type PolicyConfig, type SystemState,
} from '@shieldarc/shared';

/** What the screens show. It only ever holds what the backend said: nothing here is optimistic. */
export interface SocketState {
  connected: boolean;
  policy: PolicyConfig | null;
  state: SystemState | null;
  alerts: Alert[];
  requests: PermissionRequest[];
  arcade: ArcadeProfile | null;
  trustTrap: TrustTrapState | null;
}

export type SocketAction =
  | { type: 'connected' }
  | { type: 'disconnected' }
  | { type: 'message'; raw: unknown }
  | { type: 'loaded'; alerts: Alert[]; requests: PermissionRequest[] }
  | { type: 'arcadeLoaded'; snapshot: ArcadeSnapshot };

export const MAX_ALERTS = 200;
export const initialSocketState: SocketState = { connected: false, policy: null, state: null, alerts: [], requests: [], arcade: null, trustTrap: null };

const byNewest = (a: Alert, b: Alert) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0);
const mergeById = <T extends { id: string }>(live: T[], loaded: T[]) => [...live, ...loaded.filter((l) => !live.some((x) => x.id === l.id))];

/** Pure, so it can be tested without a socket. An invalid message returns the very same state object. */
export function socketReducer(s: SocketState, action: SocketAction): SocketState {
  switch (action.type) {
    case 'connected': return { ...s, connected: true };
    case 'disconnected': return { ...s, connected: false };
    case 'loaded':
      return {
        ...s,
        alerts: mergeById(s.alerts, action.alerts).sort(byNewest).slice(0, MAX_ALERTS),
        requests: mergeById(s.requests, action.requests),
      };
    case 'arcadeLoaded': return { ...s, arcade: action.snapshot.profile, trustTrap: action.snapshot.trustTrap };
    case 'message': {
      const parsed = serverMsgSchema.safeParse(action.raw);
      if (!parsed.success) return s;
      const m = parsed.data;
      switch (m.type) {
        case 'policy': return { ...s, policy: m.policy };
        case 'system': return { ...s, state: m.state };
        case 'alert': return { ...s, alerts: [m.alert, ...s.alerts.filter((a) => a.id !== m.alert.id)].slice(0, MAX_ALERTS) };
        case 'permissionRequest': return { ...s, requests: [...s.requests.filter((r) => r.id !== m.request.id), m.request] };
        case 'permissionDecision': return { ...s, requests: s.requests.filter((r) => r.id !== m.id) };
        // The `policy` and `system` messages that follow a reset update the rest.
        case 'demoReset': return { ...s, alerts: [], requests: [] };
        case 'arcade': return { ...s, arcade: m.profile, trustTrap: m.trustTrap ?? s.trustTrap };
      }
    }
  }
}
