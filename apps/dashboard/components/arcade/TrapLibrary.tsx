'use client';
import { useState } from 'react';
import { TRUST_TRAP_CHATS } from '@shieldarc/shared';
import { useArcade } from '@/lib/arcade/ArcadeProvider';
import { badgeById, LIBRARY_BADGE } from '@/lib/arcade/trustTrap/badges';
import { CHATS } from '@/lib/arcade/trustTrap/content';
import { COPY, fill } from '@/lib/arcade/trustTrap/copy';
import { libraryCards } from '@/lib/arcade/trustTrap/selectors';
import { tacticById } from '@/lib/arcade/trustTrap/tactics';
import { Arc } from './art/Arc';
import { Backdrop } from './art/Backdrop';
import { BadgeMedal } from './art/BadgeMedal';
import { Avatar } from './art/Character';
import { Icon, TacticIcon } from './art/Icon';
import { BackButton, CoinChip, GameTitle, GearButton, HudBar, HudDivider, SoundButton, StreakMeter } from './Hud';
import { HowToPlay, PausePanel } from './overlays';
import { Screen } from './Screen';
import { useSound } from './sound';
import { ActionPill, KidButton, ProgressBar, Highlight } from './ui';
import { useKeys } from './useKeys';

export function TrapLibrary() {
  const { snapshot } = useArcade();
  const play = useSound();
  const cards = libraryCards(snapshot.trustTrap);
  const found = cards.filter((c) => c.found).length;
  const [picked, setPicked] = useState<number | null>(null);
  const idx = picked ?? Math.max(0, cards.findIndex((c) => c.found));
  const card = cards[idx]!;
  const tactic = tacticById(card.tacticId);
  const chat = TRUST_TRAP_CHATS[card.chatId];
  const badgeId = LIBRARY_BADGE[card.chatId];
  const [panel, setPanel] = useState<null | 'settings' | 'howto'>(null);
  const go = (n: number) => { if (n >= 0 && n < cards.length) { play('tap'); setPicked(n); } };
  useKeys({ ArrowLeft: () => go(idx - 1), ArrowRight: () => go(idx + 1) }, panel === null);
  const L = COPY.library;

  return (
    <Screen
      hud={
        <HudBar
          left={<><BackButton label="Inbox" href="/arcade/trust-trap" /><HudDivider /><GameTitle icon="book" text={L.title} /></>}
          center={<><span className="rounded-full border-2 border-white/30 bg-arc-hud-dark/60 px-4 py-1 font-mono text-xl font-bold">{found}/9 found</span></>}
          right={<><StreakMeter value={snapshot.trustTrap.trustStreak} /><CoinChip /><SoundButton /><GearButton onClick={() => setPanel('settings')} /></>}
        />
      }
      stage={
        <div className="relative h-full w-full">
          <Backdrop id="library-nook" />
          <div className="absolute left-[200px] top-[70px] w-[600px] rounded-[32px] bg-[#7A5430] p-4 shadow-[0_16px_32px_rgba(11,26,58,.35)]">
            <div className="rounded-[24px] bg-[#E8C99B] p-5">
              <div className="flex items-end justify-between rounded-2xl bg-arc-cream px-5 py-3">
                <div><h2 className="text-[30px] font-extrabold leading-tight text-ink">{L.board}</h2><p className="text-xl font-medium text-arc-muted">{L.boardLine}</p></div>
                <div className="w-32 text-right"><span className="font-mono text-xl font-bold text-ink">{found}/9</span><ProgressBar value={found} max={9} color="#FFC72C" height={12} className="mt-1" /></div>
              </div>
              <div className="mt-4 grid grid-cols-3 gap-3" role="listbox" aria-label={L.board}>
                {cards.map((c, i) => {
                  const on = i === idx;
                  const t = tacticById(c.tacticId);
                  return (
                    <button key={c.tacticId} type="button" role="option" aria-selected={on}
                      aria-label={c.found ? t.name : `Hidden trap from ${TRUST_TRAP_CHATS[c.chatId].name}'s chat`}
                      onClick={() => go(i)}
                      className={`arc-focus relative flex h-[150px] flex-col items-center justify-center rounded-[20px] ${c.found ? 'bg-white' : 'bg-navy'} ${on ? 'shadow-[0_0_0_4px_#FFC72C]' : ''}`}>
                      <span className={`absolute left-1/2 top-2.5 h-3.5 w-3.5 -translate-x-1/2 rounded-full ${c.found ? 'bg-primary' : 'bg-arc-amber'}`} />
                      {c.found ? (
                        <>
                          {c.recognised && <span className="absolute right-2.5 top-2.5 flex h-7 w-7 items-center justify-center rounded-full bg-emerald-600 text-white"><Icon name="check" size={16} /></span>}
                          <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-arc-soft-sky"><TacticIcon id={c.tacticId} size={32} /></span>
                          <span className="mt-2 px-2 text-center text-xl font-extrabold leading-tight text-ink">{t.name}</span>
                        </>
                      ) : (
                        <>
                          <span className="absolute right-3 top-2.5 text-sky"><Icon name="lock" size={18} /></span>
                          <span className="text-5xl font-extrabold text-sky">?</span>
                          <span className="mt-2 rounded-full bg-white px-3 py-0.5 text-base font-bold text-navy">{TRUST_TRAP_CHATS[c.chatId].name}&apos;s chat</span>
                        </>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
          <div className="absolute bottom-[40px] left-[20px]"><Arc pose="point" expression="tip" height={200} /></div>
        </div>
      }
      panel={
        <div className="flex h-full flex-col px-12 pb-8 pt-9">
          <p className="text-xl font-semibold text-arc-muted">Trap {idx + 1} of 9</p>
          {card.found ? (
            <>
              <div className="mt-4 flex items-center gap-5">
                <span className="flex h-24 w-24 shrink-0 items-center justify-center rounded-3xl bg-arc-amber"><TacticIcon id={card.tacticId} size={52} /></span>
                <div>
                  <h2 className="text-[40px] font-extrabold leading-tight text-ink">{tactic.name}</h2>
                  <span className="mt-1 inline-flex items-center gap-2 rounded-full border border-[#C9DDFF] bg-arc-soft-sky px-3 py-1 text-lg font-semibold text-navy">
                    <Avatar id={card.chatId} size={26} />Found in {chat.name}&apos;s chat · {chat.app}
                  </span>
                </div>
              </div>
              <h3 className="mt-6 text-xl font-semibold text-arc-muted">{L.soundsLike}</h3>
              <div className="mt-2 flex items-start gap-3 rounded-3xl border-2 border-[#C9DDFF] bg-[#F6F9FE] p-4">
                <Avatar id={card.chatId} size={48} />
                <p className="text-[22px] font-medium leading-snug text-ink"><Highlight text={tactic.quote} phrase={tactic.highlight} /></p>
              </div>
              <h3 className="mt-5 text-xl font-semibold text-arc-muted">{L.why}</h3>
              <p className="mt-1 text-[24px] font-medium leading-snug text-ink">{tactic.why}</p>
              <h3 className="mt-5 text-xl font-semibold text-arc-muted">{L.doThis}</h3>
              <div className="mt-2 flex gap-3">{tactic.do.map((a) => <ActionPill key={a} action={a} />)}</div>
              {badgeId && (
                <div className="mt-5 flex items-center gap-4 rounded-3xl border-2 border-[#C9DDFF] bg-arc-soft-sky px-5 py-3">
                  <BadgeMedal id={badgeId} earned={snapshot.trustTrap.badges.includes(badgeId)} size={48} />
                  <span className="flex-1 text-xl font-bold text-ink">{badgeById(badgeId).name}</span>
                  <span className="text-lg font-semibold text-navy">
                    {snapshot.trustTrap.badges.includes(badgeId) ? L.badgeEarned : <span className="flex items-center gap-1"><Icon name="lock" size={18} />{badgeById(badgeId).lockHint}</span>}
                  </span>
                </div>
              )}
            </>
          ) : (
            <>
              <div className="mt-4 flex items-center gap-5">
                <span className="flex h-24 w-24 shrink-0 items-center justify-center rounded-3xl bg-navy text-5xl font-extrabold text-sky">?</span>
                <div>
                  <h2 className="text-[40px] font-extrabold text-ink">{L.hidden}</h2>
                  <p className="text-xl font-medium text-arc-muted">{fill(L.hiddenLine, { name: chat.name })}</p>
                </div>
              </div>
              <div className="mt-6 flex items-center gap-4 rounded-3xl border-2 border-[#E3EAF5] p-4">
                <Avatar id={card.chatId} size={64} />
                <div className="min-w-0">
                  <span className="text-2xl font-bold text-ink">{chat.name}</span>
                  <p className="truncate text-xl font-medium text-arc-muted">{CHATS[card.chatId].preview}</p>
                </div>
              </div>
              <div className="mt-5 flex items-center gap-4 rounded-3xl border border-arc-border bg-arc-cream p-4">
                <Avatar id="arc" size={56} />
                <p className="text-xl font-semibold text-ink">{L.arcTip}</p>
              </div>
              <div className="mt-6">
                {card.chatLocked
                  ? <KidButton disabled className="w-full">{L.skyLocked}</KidButton>
                  : <KidButton href={`/arcade/trust-trap/chat/${card.chatId}`} className="w-full">{fill(L.goTo, { name: chat.name })}</KidButton>}
              </div>
            </>
          )}
          <div className="mt-auto grid grid-cols-2 gap-4 pt-5">
            <KidButton variant="secondary" disabled={idx === 0} onClick={() => go(idx - 1)}>{L.prev}</KidButton>
            <KidButton variant="secondary" disabled={idx === cards.length - 1} onClick={() => go(idx + 1)}>{L.next}</KidButton>
          </div>
        </div>
      }
      overlay={
        <>
          {panel === 'howto' && <HowToPlay onClose={() => setPanel(null)} />}
          {panel === 'settings' && <PausePanel mode="settings" onClose={() => setPanel(null)} onHowTo={() => setPanel('howto')} />}
        </>
      }
    />
  );
}
