'use client';
import Link from 'next/link';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useArcade } from '@/lib/arcade/ArcadeProvider';
import { COPY } from '@/lib/arcade/trustTrap/copy';
import type { IconName } from '@/lib/arcade/types';
import { Icon } from './art/Icon';
import { useSound } from './sound';

export function HudBar({ left, center, right }: { left: ReactNode; center?: ReactNode; right: ReactNode }) {
  return (
    <header className="relative flex h-[76px] items-center gap-4 px-6 text-white" style={{ background: 'linear-gradient(90deg,#163A7A,#1A75FF)' }}>
      <div className="flex shrink-0 items-center gap-4 whitespace-nowrap">{left}</div>
      <div className="flex min-w-0 flex-1 items-center justify-center gap-3 whitespace-nowrap">{center}</div>
      <div className="flex shrink-0 items-center gap-3 whitespace-nowrap">{right}</div>
    </header>
  );
}

export function BackButton({ label, href, onClick }: { label: string; href?: string; onClick?: () => void }) {
  const play = useSound();
  const cls = 'arc-focus flex h-12 items-center gap-2 rounded-2xl bg-arc-hud-dark/70 px-5 text-2xl font-bold text-white hover:bg-arc-hud-dark';
  const inner = <><Icon name="arrow-left" size={24} />{label}</>;
  return href
    ? <Link href={href} className={cls} onClick={() => play('tap')}>{inner}</Link>
    : <button type="button" className={cls} onClick={() => { play('tap'); onClick?.(); }}>{inner}</button>;
}

export function HudDivider() {
  return <span className="h-9 w-px bg-white/25" aria-hidden="true" />;
}

export function GameTitle({ icon, text }: { icon: IconName | ReactNode; text: string }) {
  return (
    <div className="flex items-center gap-3">
      <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/15">
        {typeof icon === 'string' ? <Icon name={icon as IconName} size={26} /> : icon}
      </span>
      <h1 className="text-[32px] font-extrabold tracking-tight">{text}</h1>
    </div>
  );
}

export function HudPill({ children, tone = 'light' }: { children: ReactNode; tone?: 'light' | 'sky' | 'outline' }) {
  const t = tone === 'sky' ? 'bg-sky text-navy' : tone === 'outline' ? 'border-2 border-white/60 text-white' : 'bg-white text-navy';
  return <span className={`rounded-full px-4 py-1.5 text-xl font-bold ${t}`}>{children}</span>;
}

export function CoinChip() {
  const { snapshot } = useArcade();
  const target = snapshot.profile.shieldCoins;
  const [shown, setShown] = useState(target);
  const [pulse, setPulse] = useState(0);
  const prev = useRef(target);
  useEffect(() => {
    const from = prev.current;
    prev.current = target;
    if (from === target) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || target < from) { setShown(target); return; }
    setPulse((p) => p + 1);
    const t0 = performance.now();
    let raf = 0;
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / 700);
      setShown(Math.round(from + (target - from) * k));
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target]);
  return (
    <span key={pulse} id="arc-coin-chip" className={`flex h-14 items-center gap-2 rounded-2xl bg-arc-amber px-5 text-ink ${pulse ? 'arc-pulse' : ''}`} aria-label={`${target} Shield Coins`}>
      <span className="text-[#E08A00]"><Icon name="coin" size={28} /></span>
      <span className="font-mono text-2xl font-bold">{shown}</span>
    </span>
  );
}

export function StreakMeter({ value }: { value: number }) {
  const v = Math.min(value, 5);
  return (
    <div className="flex h-14 items-center gap-3 rounded-2xl bg-arc-hud-dark px-5" aria-label={`Trust Streak ${v} of 5`}>
      <span className="text-xl font-bold">Trust Streak</span>
      <span className="flex gap-1.5">
        {Array.from({ length: 5 }, (_, i) => (
          <span key={i} className="block h-5 w-10 rounded-[10px] transition-colors" style={{ background: i < v ? '#FFC72C' : '#3B5A99' }} />
        ))}
      </span>
      <span className="font-mono text-xl font-bold">{v}/5</span>
    </div>
  );
}

function RoundButton({ label, icon, onClick, pressed }: { label: string; icon: IconName; onClick: () => void; pressed?: boolean }) {
  return (
    <button type="button" aria-label={label} aria-pressed={pressed} onClick={onClick}
      className="arc-focus flex h-14 w-14 items-center justify-center rounded-full bg-arc-hud-dark text-white hover:bg-[#0A1F47]">
      <Icon name={icon} size={26} />
    </button>
  );
}

export function SoundButton() {
  const { settings, updateSettings } = useArcade();
  const play = useSound();
  return (
    <RoundButton
      label={settings.muted ? 'Sound off. Turn sound on' : 'Sound on. Turn sound off'}
      icon={settings.muted ? 'sound-off' : 'sound-on'}
      pressed={!settings.muted}
      onClick={() => { updateSettings({ muted: !settings.muted }); if (settings.muted) play('tap'); }}
    />
  );
}

export function GearButton({ onClick }: { onClick: () => void }) {
  return <RoundButton label="Settings" icon="gear" onClick={onClick} />;
}

export function PauseButton({ onClick }: { onClick: () => void }) {
  return <RoundButton label="Pause" icon="pause" onClick={onClick} />;
}

export function EasyHardToggle({ onHard }: { onHard: () => void }) {
  const { settings, updateSettings } = useArcade();
  const play = useSound();
  const hard = settings.difficultyView === 'hard';
  const seg = 'arc-focus flex h-12 items-center gap-2 rounded-full px-6 text-xl font-bold';
  return (
    <div role="radiogroup" aria-label="Difficulty" className="flex rounded-full border-2 border-white/15 bg-arc-hud-dark/70 p-1">
      <button type="button" role="radio" aria-checked={!hard} className={`${seg} ${!hard ? 'bg-sky text-navy' : 'text-white'}`}
        onClick={() => { play('tap'); updateSettings({ difficultyView: 'easy' }); }}>Easy</button>
      <button type="button" role="radio" aria-checked={hard} className={`${seg} ${hard ? 'bg-sky text-navy' : 'text-white'}`}
        onClick={() => { play('tap'); updateSettings({ difficultyView: 'hard' }); onHard(); }}><Icon name="moon" size={22} />Hard</button>
    </div>
  );
}

/** "Easy · Ages 8–12" pill for the Hub. */
export function EasyPill() {
  return <HudPill>{COPY.hubPill}</HudPill>;
}
