'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, type CSSProperties, type ReactNode, type RefObject } from 'react';
import { TRUST_TRAP_ACTIONS } from '@shieldarc/shared';
import { useArcade } from '@/lib/arcade/ArcadeProvider';
import { COPY } from '@/lib/arcade/trustTrap/copy';
import { Arc } from './art/Arc';
import { Icon } from './art/Icon';
import { ACTION_ICON, CreamCard, KidButton } from './ui';
import { useKeys } from './useKeys';

/** Moves focus to `ref` on mount and restores the previously focused element on unmount. */
export function useDialogFocus(ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    return () => { prev?.focus?.(); };
  }, [ref]);
}

export function Dialog({ label, children, scrim = 'rgba(11,26,58,.6)' }: { label: string; children: ReactNode; scrim?: string }) {
  return (
    <div className="arc-fade absolute inset-0 z-40 flex items-center justify-center" style={{ background: scrim }}>
      <div role="dialog" aria-modal="true" aria-label={label} className="arc-pop">{children}</div>
    </div>
  );
}

/** Cream speech bubble used by Arc. `tail` = which side the tail points to. */
export function ArcBubble({ children, tail = 'left', className = '', style }: { children: ReactNode; tail?: 'left' | 'right' | 'bottom'; className?: string; style?: CSSProperties }) {
  const tailCls = tail === 'left' ? '-left-3 top-1/2 -translate-y-1/2 rotate-45 border-b border-l'
    : tail === 'right' ? '-right-3 top-1/2 -translate-y-1/2 rotate-45 border-r border-t'
    : '-bottom-3 left-12 rotate-45 border-b border-r';
  return (
    <div className={`arc-bubble-in absolute rounded-3xl border border-arc-border bg-arc-cream px-7 py-5 text-[22px] font-semibold leading-snug text-ink shadow-[0_12px_24px_rgba(11,26,58,.25)] ${className}`} style={style}>
      <span className={`absolute h-6 w-6 border-arc-border bg-arc-cream ${tailCls}`} aria-hidden="true" />
      <span className="relative">{children}</span>
    </div>
  );
}

export function PausePanel({ mode, onClose, onHowTo, showArcade = true }: {
  mode: 'pause' | 'settings'; onClose: () => void; onHowTo?: () => void; showArcade?: boolean;
}) {
  const { settings, updateSettings } = useArcade();
  const router = useRouter();
  const first = useRef<HTMLButtonElement>(null);
  useDialogFocus(first);
  useKeys({ Escape: onClose, ...(mode === 'pause' ? { Enter: onClose } : {}) });
  const P = COPY.pause;
  const title = mode === 'pause' ? P.title : COPY.settings.title;
  return (
    <Dialog label={title}>
      <CreamCard className="flex w-[520px] flex-col gap-4 p-10">
        <h2 className="mb-2 text-center text-[40px] font-extrabold text-ink">{title}</h2>
        {mode === 'pause' && <KidButton ref={first} keyHint="Esc" onClick={onClose}>{P.resume} ▸</KidButton>}
        <KidButton variant="secondary" onClick={() => updateSettings({ muted: !settings.muted })}>
          <Icon name={settings.muted ? 'sound-off' : 'sound-on'} size={26} />{settings.muted ? P.soundOff : P.soundOn}
        </KidButton>
        {onHowTo && <KidButton variant="secondary" onClick={onHowTo}><Icon name="question" size={26} />{P.howTo}</KidButton>}
        {mode === 'pause' && <KidButton variant="secondary" onClick={() => router.push('/arcade/trust-trap')}>{P.inbox}</KidButton>}
        {showArcade && <KidButton variant="secondary" onClick={() => router.push('/arcade')}>{P.arcade}</KidButton>}
        {mode === 'settings' && <KidButton ref={first} keyHint="Esc" onClick={onClose}>{COPY.settings.close}</KidButton>}
        {mode === 'pause' && <p className="mt-1 text-center text-xl font-medium text-arc-muted">{P.note}</p>}
      </CreamCard>
    </Dialog>
  );
}

export function HowToPlay({ onClose }: { onClose: () => void }) {
  const btn = useRef<HTMLButtonElement>(null);
  useDialogFocus(btn);
  useKeys({ Enter: onClose, Escape: onClose });
  const H = COPY.howTo;
  return (
    <Dialog label={H.title}>
      <CreamCard className="relative w-[760px] p-10">
        <div className="absolute -left-10 -top-16"><Arc pose="wave" height={130} /></div>
        <h2 className="mb-6 text-center text-[44px] font-extrabold text-ink">{H.title}</h2>
        <ol className="flex flex-col gap-5">
          {H.steps.map((s, i) => (
            <li key={s} className="flex flex-col gap-3">
              <div className="flex items-center gap-4">
                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-arc-btn font-mono text-2xl font-bold text-white">{i + 1}</span>
                <span className="text-[26px] font-bold text-ink">{s}</span>
              </div>
              {i === 1 && (
                <div className="ml-16 grid grid-cols-2 gap-3" aria-hidden="true">
                  {TRUST_TRAP_ACTIONS.map((a, k) => (
                    <span key={a} className="flex h-14 items-center gap-3 rounded-2xl border-2 border-sky bg-white px-4 text-xl font-bold text-navy">
                      <Icon name={ACTION_ICON[a]} size={24} /><span className="flex-1">{COPY.actions[a]}</span>
                      <span className="rounded-lg bg-arc-soft-sky px-2 font-mono text-base">{k + 1}</span>
                    </span>
                  ))}
                </div>
              )}
            </li>
          ))}
        </ol>
        <p className="mt-6 flex items-center gap-3 rounded-2xl bg-arc-soft-sky px-5 py-3 text-xl font-semibold text-navy">
          <Icon name="info" size={24} />{H.note}
        </p>
        <div className="mt-6 flex justify-center"><KidButton ref={btn} keyHint="Enter" className="w-80" onClick={onClose}>{H.button}</KidButton></div>
      </CreamCard>
    </Dialog>
  );
}

const CONFETTI = ['#FFC72C', '#96C2FF', '#2EC4B6', '#A78BFA'];
export function Confetti({ count = 24 }: { count?: number }) {
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
      {Array.from({ length: count }, (_, i) => {
        const style = { left: `${(i * 37) % 100}%`, top: -10, background: CONFETTI[i % 4], animationDelay: `${(i % 6) * 60}ms`, '--dx': `${((i * 53) % 120) - 60}px` } as CSSProperties;
        return <span key={i} className="arc-confetti-piece absolute block h-4 w-2.5 rounded-sm" style={style} />;
      })}
      {Array.from({ length: 8 }, (_, i) => (
        <span key={`s${i}`} className="arc-static-sparkle absolute text-arc-amber" style={{ left: `${10 + i * 11}%`, top: `${8 + (i % 3) * 6}%` }}><Icon name="sparkle" size={22} /></span>
      ))}
    </div>
  );
}

/** Hex shield wall: flat hex tiles fading in. */
export function ShieldWall() {
  const hexes: Array<[number, number]> = [];
  for (let r = 0; r < 6; r++) for (let c = 0; c < 9; c++) hexes.push([40 + c * 100 + (r % 2) * 50, 70 + r * 88]);
  return (
    <svg viewBox="0 0 864 600" width={864} height={600} className="pointer-events-none absolute left-0 top-0" aria-hidden="true">
      {hexes.map(([x, y], i) => (
        <path key={i} className="arc-hex" style={{ animationDelay: `${(i % 9) * 30 + Math.floor(i / 9) * 40}ms` }}
          d={`M${x} ${y - 50} l44 25 v50 l-44 25 l-44 -25 v-50 z`} fill={i % 3 ? '#96C2FF' : '#1A75FF'} opacity={0.35} />
      ))}
    </svg>
  );
}
