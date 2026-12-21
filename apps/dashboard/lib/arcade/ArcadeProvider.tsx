'use client';
import {
  emptyArcadeSnapshot, scoreChatRun,
  type ArcadeSnapshot, type TrustTrapAction, type TrustTrapChatId, type TrustTrapRunReport,
} from '@shieldarc/shared';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type JSX, type ReactNode } from 'react';
import { api } from '../client';
import { useShieldSocket } from '../ws';
import {
  DEFAULT_SETTINGS, flushQueue, loadMirror, loadSettings, saveMirror, saveSettings, submitResult,
  type ArcadeApi, type ArcadeSettings, type KV, type Mirror,
} from './persistence';

export interface ArcadeContextValue {
  ready: boolean;
  snapshot: ArcadeSnapshot;
  synced: boolean;
  pending: number;
  settings: ArcadeSettings;
  updateSettings(patch: Partial<ArcadeSettings>): void;
  submitTrustTrap(input: { chatId: TrustTrapChatId; attempts: TrustTrapAction[][] }): Promise<{ report: TrustTrapRunReport; synced: boolean; saved: boolean }>;
}

const EPOCH = '1970-01-01T00:00:00.000Z';
const arcadeApi: ArcadeApi = { getArcadeSnapshot: () => api.getArcadeSnapshot(), postTrustTrapResult: (r) => api.postTrustTrapResult(r) };

/** localStorage, or a no-op store when it is blocked (private mode, SSR). */
function storage(): KV {
  try {
    if (typeof window !== 'undefined' && window.localStorage) return window.localStorage;
  } catch { /* blocked */ }
  return { getItem: () => null, setItem: () => {}, removeItem: () => {} };
}
const newRunId = (): string =>
  typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `run-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

const Ctx = createContext<ArcadeContextValue | null>(null);

/**
 * The child's arcade state. The backend is the source of truth; this keeps a localStorage mirror so the arcade works
 * (and results queue) while the backend is down, and flushes the queue in order on reconnect. Never throws.
 */
export function ArcadeProvider({ children }: { children: ReactNode }): JSX.Element {
  const socket = useShieldSocket();
  const [ready, setReady] = useState(false);
  const [mirror, setMirrorState] = useState<Mirror>(() => ({ snapshot: emptyArcadeSnapshot(EPOCH), queue: [] }));
  const [settings, setSettings] = useState<ArcadeSettings>(DEFAULT_SETTINGS);
  const mirrorRef = useRef(mirror);
  const busy = useRef<Promise<unknown>>(Promise.resolve());

  const setMirror = useCallback((m: Mirror) => {
    mirrorRef.current = m;
    setMirrorState(m);
    saveMirror(storage(), m);
  }, []);
  /** Runs mirror updates one at a time, so a submit and a flush never race. */
  const serial = useCallback(<T,>(fn: () => Promise<T>): Promise<T> => {
    const run = busy.current.then(fn, fn);
    busy.current = run.catch(() => undefined);
    return run;
  }, []);

  const refresh = useCallback(() => serial(async () => {
    try {
      let m = mirrorRef.current;
      if (m.queue.length > 0) m = await flushQueue(arcadeApi, m);
      else {
        const res = await arcadeApi.getArcadeSnapshot();
        if (res.ok) m = { snapshot: res.data, queue: [] };
      }
      if (m !== mirrorRef.current) setMirror(m);
    } catch (err) {
      console.warn('[arcade] refresh failed', err);
    }
  }), [serial, setMirror]);

  // Mount: load the mirror and settings, then ask the backend.
  useEffect(() => {
    const kv = storage();
    const m = loadMirror(kv, new Date().toISOString());
    mirrorRef.current = m;
    setMirrorState(m);
    setSettings(loadSettings(kv));
    setReady(true);
    void refresh();
  }, [refresh]);

  // Reconnect: flush the queue, then take the server's snapshot.
  const wasConnected = useRef(socket.connected);
  useEffect(() => {
    if (socket.connected && !wasConnected.current) void refresh();
    wasConnected.current = socket.connected;
  }, [socket.connected, refresh]);

  // Live updates from the socket (another tab, a demo reset) while nothing is queued.
  useEffect(() => {
    if (!ready || !socket.trustTrap || !socket.arcade) return;
    if (mirrorRef.current.queue.length > 0) return;
    const next = { snapshot: { profile: socket.arcade, trustTrap: socket.trustTrap }, queue: [] };
    setMirror(next);
  }, [ready, socket.trustTrap, socket.arcade, setMirror]);

  const updateSettings = useCallback((patch: Partial<ArcadeSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      saveSettings(storage(), next);
      return next;
    });
  }, []);

  const submitTrustTrap = useCallback(
    (input: { chatId: TrustTrapChatId; attempts: TrustTrapAction[][] }) => serial(async () => {
      const now = new Date().toISOString();
      const result = { runId: newRunId(), chatId: input.chatId, attempts: input.attempts, playedAt: now };
      try {
        const out = await submitResult(arcadeApi, mirrorRef.current, result, now);
        setMirror(out.mirror);
        return { report: out.report, synced: out.synced, saved: out.saved };
      } catch (err) {
        console.warn('[arcade] submit failed', err);
        const run = scoreChatRun(input.chatId, input.attempts);
        const report: TrustTrapRunReport = {
          chatId: input.chatId, ...run, coinsEarned: 0, newBadges: [], bonusCoins: 0,
          trustStreak: mirrorRef.current.snapshot.trustTrap.trustStreak, firstCompletion: false,
        };
        return { report, synced: false, saved: false };
      }
    }),
    [serial, setMirror],
  );

  const value = useMemo<ArcadeContextValue>(() => ({
    ready,
    snapshot: mirror.snapshot,
    synced: socket.connected && mirror.queue.length === 0,
    pending: mirror.queue.length,
    settings, updateSettings, submitTrustTrap,
  }), [ready, mirror, socket.connected, settings, updateSettings, submitTrustTrap]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useArcade(): ArcadeContextValue {
  const v = useContext(Ctx);
  if (!v) throw new Error('useArcade must be used inside <ArcadeProvider>');
  return v;
}
