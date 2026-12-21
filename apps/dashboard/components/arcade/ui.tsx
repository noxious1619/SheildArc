'use client';
import Link from 'next/link';
import { forwardRef, type CSSProperties, type ReactNode } from 'react';
import type { TrustTrapAction } from '@shieldarc/shared';
import { COPY } from '@/lib/arcade/trustTrap/copy';
import type { IconName } from '@/lib/arcade/types';
import { Icon } from './art/Icon';
import { useSound } from './sound';

export function KeyHint({ k, light = false }: { k: string; light?: boolean }) {
  return (
    <span className={`inline-flex min-w-8 items-center justify-center rounded-lg px-2 font-mono text-base font-semibold leading-7 ${light ? 'bg-white/20 text-white' : 'bg-arc-soft-sky text-navy'}`}>
      {k}
    </span>
  );
}

const btnBase = 'arc-focus relative inline-flex h-16 items-center justify-center gap-2 whitespace-nowrap rounded-[20px] px-6 text-2xl font-bold transition-colors disabled:cursor-not-allowed';
const btnTone = {
  primary: 'bg-arc-btn text-white shadow-[0_8px_20px_rgba(20,100,230,.3)] hover:bg-arc-btn-hover disabled:bg-[#9DB4D9] disabled:shadow-none',
  secondary: 'border-2 border-navy bg-white text-navy hover:bg-arc-soft-sky disabled:border-[#C9D6EA] disabled:text-[#8C99AE] disabled:hover:bg-white',
};

type KidButtonProps = {
  variant?: 'primary' | 'secondary'; keyHint?: string; children: ReactNode; className?: string;
  onClick?: () => void; disabled?: boolean; href?: string; ariaLabel?: string;
};

export const KidButton = forwardRef<HTMLButtonElement, KidButtonProps>(function KidButton(
  { variant = 'primary', keyHint, children, className = '', onClick, disabled, href, ariaLabel }, ref,
) {
  const play = useSound();
  const cls = `${btnBase} ${btnTone[variant]} ${className}`;
  const hint = keyHint ? <span className={`ml-1 shrink-0 rounded-md border px-1.5 font-mono text-base font-semibold ${variant === 'primary' ? 'border-white/40' : 'border-navy/30'} ${variant === 'primary' ? 'text-white/80' : 'text-navy/70'}`}>{keyHint}</span> : null;
  if (href && !disabled) {
    return <Link href={href} className={cls} aria-label={ariaLabel} onClick={() => { play('tap'); onClick?.(); }}>{children}{hint}</Link>;
  }
  return (
    <button ref={ref} type="button" className={cls} disabled={disabled} aria-label={ariaLabel} onClick={() => { play('tap'); onClick?.(); }}>
      {children}{hint}
    </button>
  );
});

export const ACTION_ICON: Record<TrustTrapAction, IconName> = { reply: 'chat', verify: 'question', block: 'shield-outline', 'tell-adult': 'adult' };

/** The 4 chat buttons: always identical (white, sky border), never colour-coded. */
export function ActionButton({ action, keyNum, disabled, onClick }: { action: TrustTrapAction; keyNum: number; disabled: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-disabled={disabled}
      aria-keyshortcuts={String(keyNum)}
      onClick={() => { if (!disabled) onClick(); }}
      className={`arc-focus flex h-16 w-full items-center gap-4 rounded-[20px] border-2 border-sky bg-white px-5 text-left text-2xl font-bold text-navy transition-colors ${disabled ? 'cursor-not-allowed opacity-40' : 'hover:bg-arc-soft-sky'}`}
    >
      <Icon name={ACTION_ICON[action]} size={28} />
      <span className="flex-1">{COPY.actions[action]}</span>
      <KeyHint k={String(keyNum)} />
    </button>
  );
}

/** Non-clickable action pill ("Next time, try:", "Do this"). */
export function ActionPill({ action }: { action: TrustTrapAction }) {
  return (
    <span className="flex h-14 min-w-0 flex-1 items-center gap-2 whitespace-nowrap rounded-2xl border-2 border-[#D6E6FF] bg-white px-3 text-lg font-bold text-navy">
      <span className="shrink-0 text-primary"><Icon name={action === 'block' ? 'shield' : ACTION_ICON[action]} size={20} /></span>
      <span className="flex-1">{COPY.actions[action]}</span>
      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#DDF5E6] text-emerald-700"><Icon name="check" size={18} /></span>
    </span>
  );
}

export function CreamCard({ children, className = '', style }: { children: ReactNode; className?: string; style?: CSSProperties }) {
  return (
    <div className={`rounded-[32px] border border-arc-border bg-arc-cream shadow-[0_24px_48px_rgba(11,26,58,.35)] ${className}`} style={style}>
      {children}
    </div>
  );
}

export function Chip({ tone = 'sky', check = false, icon, children, className = '' }: { tone?: 'amber' | 'sky' | 'grey'; check?: boolean; icon?: ReactNode; children: ReactNode; className?: string }) {
  const t = tone === 'amber' ? 'bg-arc-amber-soft border-arc-amber text-ink' : tone === 'grey' ? 'bg-[#EEF1F6] border-[#DDE3EC] text-arc-muted' : 'bg-arc-soft-sky border-[#C9DDFF] text-navy';
  return (
    <span className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-base font-semibold ${t} ${className}`}>
      {icon}{children}{check && <span className="text-emerald-700"><Icon name="check" size={18} /></span>}
    </span>
  );
}

/** Text with one phrase marked in amber. */
export function Highlight({ text, phrase }: { text: string; phrase?: string }) {
  const i = phrase ? text.indexOf(phrase) : -1;
  if (!phrase || i < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, i)}
      <mark className="rounded-md bg-arc-highlight px-1 font-bold text-ink">{phrase}</mark>
      {text.slice(i + phrase.length)}
    </>
  );
}

export function Toast({ children }: { children: ReactNode }) {
  return (
    <div role="status" className="arc-toast absolute left-1/2 top-[92px] -translate-x-1/2 whitespace-nowrap z-50 rounded-2xl border border-arc-border bg-arc-cream px-6 py-3 text-xl font-semibold text-ink shadow-[0_12px_24px_rgba(11,26,58,.25)]">
      {children}
    </div>
  );
}

export function ProgressBar({ value, max, color = '#1A75FF', track = '#EAF2FF', height = 16, className = '' }: { value: number; max: number; color?: string; track?: string; height?: number; className?: string }) {
  const pct = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  return (
    <div className={`overflow-hidden rounded-full ${className}`} style={{ height, background: track }} role="progressbar" aria-valuemin={0} aria-valuemax={max} aria-valuenow={value}>
      <div className="h-full rounded-full transition-[width] duration-500" style={{ width: `${pct}%`, background: color }} />
    </div>
  );
}
