'use client';
import { useEffect, useRef } from 'react';

/**
 * Window keydown map (keys are `KeyboardEvent.key` values, e.g. '1', 'Enter', ' ', 'Escape', 'ArrowLeft', 'r').
 * Letter keys match either case. Ignores repeats and modifier combos.
 */
export function useKeys(map: Record<string, () => void>, enabled = true) {
  const ref = useRef(map);
  ref.current = map;
  useEffect(() => {
    if (!enabled) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      const fn = ref.current[k] ?? ref.current[e.key];
      if (!fn) return;
      // Let Enter/Space on a focused button act as a click instead of firing twice.
      const t = e.target as HTMLElement | null;
      const btn = t?.closest?.('button,a') as HTMLButtonElement | null;
      if ((k === 'Enter' || k === ' ') && btn && !btn.disabled && btn.getAttribute('aria-disabled') !== 'true') return;
      e.preventDefault();
      fn();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [enabled]);
}
