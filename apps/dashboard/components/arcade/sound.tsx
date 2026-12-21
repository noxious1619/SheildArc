'use client';
import { createContext, useCallback, useContext, useEffect, useRef, type ReactNode } from 'react';
import { useArcade } from '@/lib/arcade/ArcadeProvider';

export type Cue = 'tap' | 'pop' | 'send' | 'smart' | 'okay' | 'miss' | 'coin' | 'badge' | 'whoosh';
type Note = [freq: number, start: number, dur: number, type?: OscillatorType, endFreq?: number];

// Short, soft cues: sine/triangle, ≤ 400 ms, peak gain 0.15. Nothing harsh, even for a miss.
const CUES: Record<Cue, Note[]> = {
  tap: [[660, 0, 0.06, 'sine']],
  pop: [[880, 0, 0.08, 'sine', 1040]],
  send: [[520, 0, 0.08, 'triangle', 780]],
  smart: [[660, 0, 0.12, 'triangle'], [880, 0.1, 0.18, 'triangle']],
  okay: [[600, 0, 0.14, 'sine'], [700, 0.12, 0.14, 'sine']],
  miss: [[220, 0, 0.3, 'triangle', 180]],
  coin: [[988, 0, 0.08, 'sine'], [1319, 0.07, 0.2, 'sine']],
  badge: [[523, 0, 0.12, 'triangle'], [659, 0.1, 0.12, 'triangle'], [784, 0.2, 0.12, 'triangle'], [1047, 0.3, 0.1, 'triangle']],
  whoosh: [[300, 0, 0.2, 'sine', 600]],
};

const Ctx = createContext<(cue: Cue) => void>(() => {});

export function SoundProvider({ children }: { children: ReactNode }) {
  const { settings } = useArcade();
  const ac = useRef<AudioContext | null>(null);
  const muted = useRef(settings.muted);
  muted.current = settings.muted;

  useEffect(() => {
    const wake = () => {
      try {
        if (!ac.current) ac.current = new AudioContext();
        if (ac.current.state === 'suspended') void ac.current.resume();
      } catch { /* no audio */ }
    };
    window.addEventListener('pointerdown', wake);
    window.addEventListener('keydown', wake);
    return () => { window.removeEventListener('pointerdown', wake); window.removeEventListener('keydown', wake); };
  }, []);
  useEffect(() => () => { void ac.current?.close(); }, []);

  const play = useCallback((cue: Cue) => {
    const ctx = ac.current;
    if (muted.current || !ctx || ctx.state !== 'running') return;
    const t0 = ctx.currentTime;
    for (const [freq, start, dur, type = 'sine', endFreq] of CUES[cue]) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, t0 + start);
      if (endFreq) osc.frequency.linearRampToValueAtTime(endFreq, t0 + start + dur);
      g.gain.setValueAtTime(0, t0 + start);
      g.gain.linearRampToValueAtTime(0.15, t0 + start + 0.015);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + start + dur);
      osc.connect(g).connect(ctx.destination);
      osc.start(t0 + start);
      osc.stop(t0 + start + dur + 0.02);
    }
  }, []);

  return <Ctx.Provider value={play}>{children}</Ctx.Provider>;
}

export const useSound = () => useContext(Ctx);
