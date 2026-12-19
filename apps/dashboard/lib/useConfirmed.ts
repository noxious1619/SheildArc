'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Result } from './api';

const WAIT_MS = 6000;

/**
 * "Never optimistic". `run` sends a request and the control shows a pending state until the socket reports
 * the change (`changed(valueWhenSent, valueNow)`). Nothing is shown as done before the backend says so.
 * A failed request shows its error and clears the pending state; a 401 has already sent the app to /unlock.
 */
export function useConfirmed<T>(current: T, changed: (sent: T, now: T) => boolean) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const sent = useRef(current);
  const changedRef = useRef(changed);
  changedRef.current = changed;

  useEffect(() => {
    if (busy && changedRef.current(sent.current, current)) setBusy(false);
  }, [busy, current]);

  useEffect(() => {
    if (!busy) return;
    const id = setTimeout(() => {
      setBusy(false);
      setError('The backend accepted the change but the live update has not arrived. Check the connection.');
    }, WAIT_MS);
    return () => clearTimeout(id);
  }, [busy]);

  const run = useCallback(async (call: () => Promise<Result<unknown>>) => {
    setError('');
    sent.current = current;
    setBusy(true);
    const r = await call();
    if (!r.ok) {
      setBusy(false);
      if (r.status !== 401) setError(r.status === 0 ? 'Cannot reach the backend. Is it running?' : r.error);
      return false;
    }
    return true;
  }, [current]);

  return { busy, error, run, clearError: () => setError('') };
}

/** A policy edit is confirmed when the live policy version goes up. */
export const versionRose = (sent: number, now: number) => now > sent;
