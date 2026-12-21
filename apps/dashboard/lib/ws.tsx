'use client';
import { createContext, useContext, useEffect, useReducer, useRef, type ReactNode } from 'react';
import { api } from './client';
import { WS_URL } from './config';
import { initialSocketState, MAX_ALERTS, socketReducer, type SocketState } from './socketState';

const RECONNECT_MS = [1000, 2000, 5000]; // then it stays at 5 s
const Ctx = createContext<SocketState>(initialSocketState);

/**
 * ONE socket for the whole app. It says `hello`, reconnects with backoff, and validates every message
 * (`socketReducer` ignores the invalid ones). The hub only sends `policy` and `system` on hello, so the alerts
 * and the pending requests are loaded over REST each time it connects.
 */
export function ShieldSocketProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(socketReducer, initialSocketState);
  const version = useRef(0);
  useEffect(() => { version.current = state.policy?.version ?? 0; }, [state.policy]);

  useEffect(() => {
    let closed = false;
    let ws: WebSocket | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let attempt = 0;

    const load = async () => {
      const [alerts, requests] = await Promise.all([api.listAlerts({ limit: MAX_ALERTS }), api.listPermissions('pending')]);
      if (!closed && alerts.ok && requests.ok) dispatch({ type: 'loaded', alerts: alerts.data, requests: requests.data });
      const arcade = await api.getArcadeSnapshot();
      if (!closed && arcade.ok) dispatch({ type: 'arcadeLoaded', snapshot: arcade.data });
    };
    const open = () => {
      const socket = new WebSocket(WS_URL);
      ws = socket;
      socket.onopen = () => {
        attempt = 0;
        dispatch({ type: 'connected' });
        socket.send(JSON.stringify({ type: 'hello', client: 'dashboard', policyVersion: version.current }));
        void load();
      };
      socket.onmessage = (e) => {
        let raw: unknown;
        try { raw = JSON.parse(String(e.data)); } catch { return; }
        dispatch({ type: 'message', raw });
      };
      socket.onerror = () => socket.close();
      socket.onclose = () => {
        if (closed) return;
        dispatch({ type: 'disconnected' });
        timer = setTimeout(open, RECONNECT_MS[Math.min(attempt++, RECONNECT_MS.length - 1)]);
      };
    };
    open();
    return () => {
      closed = true;
      clearTimeout(timer);
      ws?.close();
    };
  }, []);

  return <Ctx.Provider value={state}>{children}</Ctx.Provider>;
}

/** `{ policy, state, alerts, requests, connected }` (and `arcade`, `trustTrap`), straight from the backend. */
export function useShieldSocket(): SocketState {
  return useContext(Ctx);
}
