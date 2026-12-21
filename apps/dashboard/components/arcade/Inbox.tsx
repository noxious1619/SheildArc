'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import type { TrustTrapChatId } from '@shieldarc/shared';
import { useArcade } from '@/lib/arcade/ArcadeProvider';
import { CHATS } from '@/lib/arcade/trustTrap/content';
import { COPY, fill } from '@/lib/arcade/trustTrap/copy';
import { inboxRows, inboxSummary, type InboxRow } from '@/lib/arcade/trustTrap/selectors';
import { Arc } from './art/Arc';
import { Backdrop } from './art/Backdrop';
import { Avatar, Character } from './art/Character';
import { Icon } from './art/Icon';
import { BackButton, CoinChip, EasyHardToggle, GameTitle, GearButton, HudBar, HudDivider, SoundButton, StreakMeter } from './Hud';
import { ArcBubble, HowToPlay, PausePanel } from './overlays';
import { Screen } from './Screen';
import { useSound } from './sound';
import { Chip, CreamCard, KidButton, ProgressBar, Toast } from './ui';
import { useKeys } from './useKeys';

export function AppChip({ app, small = false }: { app: string; small?: boolean }) {
  return <Chip className={small ? '!px-2.5 !py-0.5' : ''} icon={<Icon name="chat" size={16} />}>{app}</Chip>;
}

export function Inbox() {
  const { snapshot, settings, updateSettings, ready } = useArcade();
  const router = useRouter();
  const play = useSound();
  const rows = inboxRows(snapshot);
  const summary = inboxSummary(snapshot);
  const [selected, setSelected] = useState<TrustTrapChatId | null>(null);
  const sel = selected ?? summary.defaultSelected;
  const row = rows.find((r) => r.chatId === sel)!;
  const chat = CHATS[sel];
  const [panel, setPanel] = useState<null | 'settings' | 'howto'>(null);
  const [toast, setToast] = useState(false);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => { if (ready && !settings.seenHowTo) setPanel('howto'); }, [ready, settings.seenHowTo]);
  useEffect(() => () => clearTimeout(toastTimer.current), []);

  const start = (r: InboxRow) => { if (r.status !== 'locked') { play('whoosh'); router.push(`/arcade/trust-trap/chat/${r.chatId}`); } };
  const closeHowTo = () => { setPanel(null); if (!settings.seenHowTo) updateSettings({ seenHowTo: true }); };
  const showHard = () => { setToast(true); clearTimeout(toastTimer.current); toastTimer.current = setTimeout(() => setToast(false), 3000); };

  useKeys({ Enter: () => start(row), Escape: () => router.push('/arcade') }, panel === null);

  return (
    <Screen
      hud={
        <HudBar
          left={<><BackButton label="Arcade" href="/arcade" /><HudDivider /><GameTitle icon="chat" text="Trust Trap" /></>}
          center={<EasyHardToggle onHard={showHard} />}
          right={<><StreakMeter value={snapshot.trustTrap.trustStreak} /><CoinChip /><SoundButton /><GearButton onClick={() => setPanel('settings')} /></>}
        />
      }
      stage={
        <div className="relative h-full w-full">
          <Backdrop id={chat.backdrop} />
          <div className="absolute bottom-[70px] left-[110px]" key={sel}><Character id={sel} pose="wave" expression="happy" height={600} /></div>
          <ArcBubble tail="right" className="right-[150px] top-[40px] w-[420px]">{COPY.inboxArc}</ArcBubble>
          <div className="absolute right-[28px] top-[24px]"><Arc pose="stand" height={130} /></div>
          <CreamCard className="absolute bottom-[40px] left-[218px] w-[620px] px-8 py-6">
            <div className="flex items-center gap-5">
              <Avatar id={sel} size={88} ring="yellow" />
              <div className="min-w-0">
                <div className="flex items-center gap-3"><span className="text-[32px] font-extrabold text-ink">{chat.name}</span><AppChip app={chat.app} /></div>
                <p className="mt-1 truncate text-[28px] font-semibold text-ink">{chat.preview}</p>
              </div>
            </div>
            <div className="mt-4 flex items-center justify-between border-t border-[#E6D6BC] pt-4">
              <span className="text-xl font-semibold text-navy">
                {row.status === 'done' ? fill(COPY.best, { bestSmart: row.bestSmart }) : row.status === 'locked' ? COPY.lockedRow : COPY.inboxMeta}
              </span>
              {row.status === 'locked'
                ? <KidButton disabled><Icon name="lock" size={22} />Locked</KidButton>
                : <KidButton keyHint="Enter" onClick={() => start(row)}>{row.status === 'done' ? COPY.playAgain : COPY.startChat}</KidButton>}
            </div>
          </CreamCard>
        </div>
      }
      panel={
        <div className="flex h-full flex-col px-10 pb-8 pt-9">
          <div className="flex items-baseline justify-between">
            <h2 className="text-[36px] font-extrabold text-navy">{COPY.yourChats}</h2>
            <span className="text-xl font-semibold text-arc-muted">{fill(COPY.doneOf, { done: summary.done })}</span>
          </div>
          <ProgressBar value={summary.done} max={5} className="mt-3" />
          <ul className="mt-6 flex flex-col gap-3" aria-label={COPY.yourChats}>
            {rows.map((r) => {
              const on = r.chatId === sel;
              const locked = r.status === 'locked';
              return (
                <li key={r.chatId}>
                  <button
                    type="button" aria-pressed={on}
                    onClick={() => { play('tap'); setSelected(r.chatId); }}
                    onDoubleClick={() => start(r)}
                    onKeyDown={(e) => { if (e.key === 'Enter' && !e.repeat) { e.preventDefault(); setSelected(r.chatId); start(r); } }}
                    className={`arc-focus flex w-full items-center gap-4 rounded-[20px] border-2 px-4 py-3 text-left ${on ? 'border-sky border-l-[6px] border-l-primary bg-arc-soft-sky' : 'border-[#E3EAF5] bg-white hover:bg-[#F6F9FE]'} ${locked ? 'opacity-80' : ''}`}
                  >
                    <Avatar id={r.chatId} size={64} />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2"><span className={`text-2xl font-bold ${on ? 'text-primary' : 'text-ink'}`}>{r.name}</span><AppChip app={r.app} small /></span>
                      <span className="mt-0.5 block truncate text-xl font-medium text-arc-muted">{r.preview}</span>
                    </span>
                    {r.status === 'done' && (
                      <span className="flex flex-col items-end">
                        <span className="text-xl font-bold text-emerald-700">Done ✓</span>
                        <span className="flex items-center gap-1 font-mono text-lg font-bold text-ink"><span className="text-[#E08A00]"><Icon name="coin" size={18} /></span>{r.bestCoins}</span>
                      </span>
                    )}
                    {r.status === 'new' && <span className="h-4 w-4 rounded-full bg-primary" aria-label="New" />}
                    {locked && <span className="flex max-w-[150px] items-center gap-2 text-base font-semibold text-arc-muted"><Icon name="lock" size={20} />Finish 3 chats to unlock</span>}
                  </button>
                </li>
              );
            })}
          </ul>
          <div className="mt-auto grid grid-cols-2 gap-4 border-t border-[#E3EAF5] pt-5">
            <KidButton variant="secondary" onClick={() => setPanel('howto')}><Icon name="question" size={26} />{COPY.howToPlayButton}</KidButton>
            <KidButton variant="secondary" href="/arcade/trust-trap/library"><Icon name="book" size={26} />{fill(COPY.libraryButton, { found: summary.found })}</KidButton>
          </div>
        </div>
      }
      overlay={
        <>
          {toast && <Toast>{COPY.hardToast}</Toast>}
          {panel === 'howto' && <HowToPlay onClose={closeHowTo} />}
          {panel === 'settings' && <PausePanel mode="settings" onClose={() => setPanel(null)} onHowTo={() => setPanel('howto')} />}
        </>
      }
    />
  );
}
