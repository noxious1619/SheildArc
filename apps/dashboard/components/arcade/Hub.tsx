'use client';
import Link from 'next/link';
import { useEffect, useState, type ReactNode } from 'react';
import { dateKey } from '@shieldarc/shared';
import { useArcade } from '@/lib/arcade/ArcadeProvider';
import { COPY } from '@/lib/arcade/trustTrap/copy';
import { hubPanel, hubTrustTrapCard } from '@/lib/arcade/trustTrap/selectors';
import { Arc } from './art/Arc';
import { Backdrop } from './art/Backdrop';
import { BadgeMedal } from './art/BadgeMedal';
import { PhotoCardArt, TrustTrapCardArt, TurboCardArt } from './art/CardArt';
import { Avatar } from './art/Character';
import { Icon } from './art/Icon';
import { CoinChip, EasyPill, GearButton, HudBar, SoundButton } from './Hud';
import { ArcBubble, PausePanel } from './overlays';
import { Screen } from './Screen';
import { Chip, KidButton, ProgressBar } from './ui';

function GameCard({ strip, art, title, line, status, button, highlight = false }: {
  strip: string; art: ReactNode; title: string; line: string; status: ReactNode; button: ReactNode; highlight?: boolean;
}) {
  return (
    <div className={`relative flex h-[520px] w-[256px] flex-col overflow-hidden rounded-[28px] bg-white ${highlight ? 'shadow-[0_0_0_4px_#FFC72C,0_0_28px_rgba(255,199,44,.55)]' : 'shadow-[0_12px_28px_rgba(11,26,58,.3)]'}`}>
      <div className="h-3 shrink-0" style={{ background: strip }} />
      <div className="h-[200px] shrink-0 border-b border-[#D6E6FF]">{art}</div>
      <div className="flex flex-1 flex-col px-5 pb-5 pt-4">
        <h2 className="text-[28px] font-extrabold leading-tight text-ink">{title}</h2>
        <p className="mt-2 text-xl font-medium text-arc-muted">{line}</p>
        <div className="mt-auto mb-4">{status}</div>
        {button}
      </div>
    </div>
  );
}

export function Hub() {
  const { snapshot, synced } = useArcade();
  const [settings, setSettings] = useState(false);
  // Today's date is read after mount (never during the prerender).
  const [today, setToday] = useState('1970-01-01');
  useEffect(() => setToday(dateKey(new Date())), []);
  const panel = hubPanel(snapshot, today);
  const card = hubTrustTrapCard(snapshot);
  const G = COPY.games;

  const ttStatus = card.status === 'new'
    ? <div className="flex items-center gap-3"><Chip tone="amber">{COPY.newChip}</Chip><span className="text-xl font-medium text-arc-muted">{COPY.notPlayed}</span></div>
    : card.status === 'progress'
      ? <div className="flex items-center gap-3"><ProgressBar value={card.done} max={5} color="#FFC72C" className="flex-1" /><span className="font-mono text-xl font-bold text-navy">{card.done}/5 chats</span></div>
      : <span className="font-mono text-xl font-bold text-navy">5/5 chats <span className="text-emerald-700">✓</span></span>;
  const ttLabel = card.status === 'new' ? COPY.play : card.status === 'progress' ? COPY.continueGame : COPY.playAgain;
  const soon = <Chip tone="grey">{COPY.comingSoon}</Chip>;
  const soonBtn = <KidButton disabled className="w-full !px-3 !text-xl"><Icon name="lock" size={20} />{COPY.comingSoon}</KidButton>;

  return (
    <Screen
      hud={
        <HudBar
          left={<><span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/15"><Icon name="shield-outline" size={28} /></span><h1 className="text-[32px] font-extrabold">Safety Arcade</h1></>}
          center={<EasyPill />}
          right={<><CoinChip /><SoundButton /><GearButton onClick={() => setSettings(true)} /></>}
        />
      }
      stage={
        <div className="relative h-full w-full">
          <Backdrop id="arcade-room" />
          <div className="absolute left-[50px] top-[60px]"><Arc pose="wave" height={180} /></div>
          <ArcBubble className="z-10 left-[260px] top-[90px] w-[460px] opacity-100">{panel.firstVisit ? COPY.hubArcFirst : COPY.hubArc}</ArcBubble>
          <div className="absolute bottom-[28px] left-[36px] flex gap-[24px]">
            <GameCard strip="#0E9AA7" art={<TurboCardArt />} title={G['turbo-shield'].title} line={G['turbo-shield'].line} status={soon} button={soonBtn} />
            <GameCard strip="#E0A82E" art={<PhotoCardArt />} title={G['photo-clue'].title} line={G['photo-clue'].line} status={soon} button={soonBtn} />
            <div className="relative">
              {card.lastPlayed && <span className="absolute -top-4 left-1/2 z-10 -translate-x-1/2 whitespace-nowrap rounded-full bg-arc-amber px-4 py-1 text-xl font-bold text-ink">{COPY.lastPlayed}</span>}
              <GameCard strip="#1A75FF" art={<TrustTrapCardArt />} title={G['trust-trap'].title} line={G['trust-trap'].line}
                status={ttStatus} highlight={card.lastPlayed}
                button={<KidButton href="/arcade/trust-trap" className="w-full">{ttLabel}</KidButton>} />
            </div>
          </div>
        </div>
      }
      panel={
        <div className="flex h-full flex-col px-12 pb-8 pt-10">
          <div className="flex items-center gap-5">
            <Avatar id="arc" size={88} ring="yellow" />
            <div>
              <h2 className="text-[40px] font-extrabold leading-tight text-ink">{COPY.hubHi}</h2>
              <p className="text-2xl font-medium text-arc-muted">{COPY.hubReady}</p>
            </div>
          </div>
          <div className="mt-7 flex items-center gap-7 rounded-[28px] bg-arc-soft-sky p-7">
            <ScoreRing score={panel.score} empty={panel.firstVisit} />
            <div>
              <h3 className="text-[28px] font-extrabold text-ink">{COPY.hubScore}</h3>
              <p className="mt-1 text-xl font-medium text-arc-muted">{panel.firstVisit ? COPY.hubScoreEmpty : COPY.hubScoreLine}</p>
            </div>
          </div>
          <div className="mt-5 grid grid-cols-2 gap-4">
            <StatTile icon={<span className="text-arc-amber"><Icon name="star" size={32} /></span>} value={panel.dayStreak} label={COPY.hubDayStreak} />
            <StatTile icon={<BadgeMedal id="password-guardian" earned size={34} />} value={panel.badgeCount} label={COPY.hubBadges} />
          </div>
          <div className="mt-6 flex items-center justify-between">
            <h3 className="text-2xl font-bold text-ink">{COPY.hubMyBadges}</h3>
            <Link href="/arcade/badges" className="arc-focus rounded-lg text-xl font-bold text-primary">{COPY.hubSeeAll}</Link>
          </div>
          <div className="mt-3 flex justify-between">
            {panel.slots.map((s) => <BadgeMedal key={s.badgeId} id={s.badgeId} earned={s.earned} size={64} />)}
          </div>
          {panel.badgeCount === 0 && <p className="mt-3 text-xl font-medium text-arc-muted">{COPY.hubBadgesEmpty}</p>}
          <div className="mt-auto flex items-center gap-3 rounded-2xl bg-arc-soft-sky px-5 py-4 text-xl font-semibold text-navy" role="status">
            {synced
              ? <><span className="flex h-8 w-8 items-center justify-center rounded-full bg-emerald-600 text-white"><Icon name="check" size={18} /></span>{COPY.hubSynced.replace(/^✓\s*/, '')}</>
              : <><span className="text-primary"><Icon name="info" size={28} /></span>{COPY.hubOffline}</>}
          </div>
        </div>
      }
      overlay={settings ? <PausePanel mode="settings" showArcade={false} onClose={() => setSettings(false)} /> : null}
    />
  );
}

function StatTile({ icon, value, label }: { icon: ReactNode; value: number; label: string }) {
  return (
    <div className="flex items-center gap-4 rounded-[24px] border-2 border-[#D6E6FF] px-5 py-4">
      <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-arc-soft-sky">{icon}</span>
      <div><div className="font-mono text-[32px] font-bold leading-none text-ink">{value}</div><div className="mt-1 text-xl font-medium text-arc-muted">{label}</div></div>
    </div>
  );
}

function ScoreRing({ score, empty }: { score: number; empty: boolean }) {
  const r = 96;
  const c = 2 * Math.PI * r;
  return (
    <svg viewBox="0 0 228 228" width={150} height={150} role="img" aria-label={`Safety Score ${score} out of 100`} className="shrink-0">
      <circle cx={114} cy={114} r={r} fill="none" stroke="#C9DDFF" strokeWidth={18} strokeDasharray={empty ? '14 12' : undefined} />
      {!empty && score > 0 && (
        <circle cx={114} cy={114} r={r} fill="none" stroke="#1A75FF" strokeWidth={18} strokeLinecap="round"
          strokeDasharray={`${(c * score) / 100} ${c}`} transform="rotate(-90 114 114)" />
      )}
      <text x={114} y={118} textAnchor="middle" className="font-mono" fontSize={64} fontWeight={700} fill="#141619">{score}</text>
      <text x={114} y={158} textAnchor="middle" className="font-mono" fontSize={26} fill="#5B6475">/100</text>
    </svg>
  );
}
