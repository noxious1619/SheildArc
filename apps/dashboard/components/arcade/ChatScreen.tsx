'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { isChatUnlocked, TRUST_TRAP_ACTIONS, type TrustTrapChatId, type TrustTrapRunReport } from '@shieldarc/shared';
import { useArcade } from '@/lib/arcade/ArcadeProvider';
import { CHATS } from '@/lib/arcade/trustTrap/content';
import { COPY } from '@/lib/arcade/trustTrap/copy';
import {
  chatReducer, decisionsResolved, latestNpcLine, resultAttempts, stageLook, startChat, triedActions,
  type ChatState, type TranscriptItem,
} from '@/lib/arcade/trustTrap/engine';
import { nextChatId, reportStage, reportView, spottedView } from '@/lib/arcade/trustTrap/selectors';
import { badgeById } from '@/lib/arcade/trustTrap/badges';
import type { ChatContent } from '@/lib/arcade/types';
import { Arc } from './art/Arc';
import { Backdrop } from './art/Backdrop';
import { BadgeMedal } from './art/BadgeMedal';
import { Avatar, Character } from './art/Character';
import { Icon } from './art/Icon';
import { BackButton, CoinChip, HudBar, HudDivider, HudPill, PauseButton, SoundButton, StreakMeter } from './Hud';
import { ArcBubble, Confetti, Dialog, HowToPlay, PausePanel, useDialogFocus } from './overlays';
import { Screen } from './Screen';
import { useSound } from './sound';
import { ActionButton, ActionPill, Chip, CreamCard, Highlight, KidButton } from './ui';
import { useKeys } from './useKeys';

const TYPING_MS = 500;

export function ChatScreen({ chatId }: { chatId: TrustTrapChatId }) {
  const { ready, snapshot } = useArcade();
  const router = useRouter();
  const unlocked = isChatUnlocked(snapshot.trustTrap, chatId);
  useEffect(() => { if (ready && !unlocked) router.replace('/arcade/trust-trap'); }, [ready, unlocked, router]);
  // A new run every time this screen is shown. With cacheComponents, Next keeps a page you leave alive
  // (hidden) and shows it again on return, so without this a finished chat would reopen on its report.
  // Layout effects re-run each time the page is shown again, before paint.
  const [run, setRun] = useState(0);
  useLayoutEffect(() => { setRun((r) => r + 1); }, []);
  if (!ready || !unlocked || run === 0) return <div className="absolute inset-0 bg-[#4B3A6E]" />;
  return <ChatGame key={`${chatId}-${run}`} content={CHATS[chatId]} startStreak={snapshot.trustTrap.trustStreak} onRestart={() => setRun((r) => r + 1)} />;
}

function useReducedMotion() {
  const [r, setR] = useState(() => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => {
    const m = window.matchMedia('(prefers-reduced-motion: reduce)');
    const on = () => setR(m.matches);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);
  return r;
}

function ChatGame({ content, startStreak, onRestart }: { content: ChatContent; startStreak: number; onRestart: () => void }) {
  const { snapshot, submitTrustTrap } = useArcade();
  const router = useRouter();
  const play = useSound();
  const reduced = useReducedMotion();
  const reducer = useMemo(() => chatReducer(content), [content]);
  const [s, dispatch] = useReducer(reducer, content, (c) => startChat(c, startStreak));
  const [paused, setPaused] = useState(false);
  const [howTo, setHowTo] = useState(false);
  const [result, setResult] = useState<{ report: TrustTrapRunReport; synced: boolean; saved?: boolean } | null>(null);
  const [reportReady, setReportReady] = useState(false);
  const [badgeIdx, setBadgeIdx] = useState(-1);
  const submitted = useRef(false);

  // Typing indicator: each new npc line is held back for 500 ms (0 with reduced motion).
  const [typingId, setTypingId] = useState<string | null>(null);
  const seen = useRef(new Set<string>());
  const last = s.transcript[s.transcript.length - 1];
  const playRef = useRef(play);
  playRef.current = play;
  useEffect(() => {
    if (!last || seen.current.has(last.id)) return;
    seen.current.add(last.id);
    if (last.kind === 'npc') {
      if (reduced) playRef.current('pop');
      else setTypingId(last.id);
    } else if (last.kind === 'me') playRef.current('send');
  }, [last, reduced]);
  // The timer lives in its own effect keyed on typingId, so a re-render can't cancel it for good.
  useEffect(() => {
    if (!typingId) return;
    const t = setTimeout(() => { setTypingId(null); playRef.current('pop'); }, TYPING_MS);
    return () => clearTimeout(t);
  }, [typingId]);
  const typing = typingId !== null && last?.id === typingId;

  // Outcome sounds.
  const phase = s.phase;
  useEffect(() => {
    if (phase.kind === 'feedback') play(phase.outcome === 'smart' ? 'smart' : 'okay');
    if (phase.kind === 'spotted') play('miss');
  }, [phase, play]);

  // Finish: submit once, then show the report.
  useEffect(() => {
    if (phase.kind !== 'done' || submitted.current) return;
    submitted.current = true;
    void submitTrustTrap({ chatId: content.id, attempts: resultAttempts(s) }).then((r) => { setResult(r); if ((r as { saved?: boolean }).saved !== false) play('coin'); });
  }, [phase, s, content.id, submitTrustTrap, play]);
  useEffect(() => {
    if (!result) return;
    const g = setTimeout(() => setReportReady(true), 800);
    if (result.saved === false || result.report.newBadges.length === 0) return () => clearTimeout(g);
    const t = setTimeout(() => { setBadgeIdx(0); play('badge'); }, 600);
    return () => { clearTimeout(t); clearTimeout(g); };
  }, [result, play]);

  const look = stageLook(s, content);
  const npc = latestNpcLine(s, content);
  const decision = s.beat < 4 ? content.beats[s.beat]!.decision : null;
  const canAdvance = !typing && (phase.kind === 'lines' || phase.kind === 'outro');
  const deciding = phase.kind === 'decide' && !typing;
  const tried = triedActions(s);
  const overlayOpen = paused || howTo;
  const saved = result?.saved !== false;
  const badgeCount = result && saved ? result.report.newBadges.length : 0;
  const badgeOpen = result !== null && badgeIdx >= 0 && badgeIdx < badgeCount;
  const badgesDone = badgeCount === 0 || badgeIdx >= badgeCount;

  const advance = () => { if (canAdvance || phase.kind === 'feedback') { if (phase.kind === 'feedback') play('tap'); dispatch({ type: 'advance' }); } };
  const choose = (i: number) => { const a = TRUST_TRAP_ACTIONS[i]!; if (deciding && !tried.includes(a)) dispatch({ type: 'choose', action: a }); };

  const next = result ? nextChatId(snapshot.trustTrap, content.id) : null;
  const goNext = () => { play('whoosh'); router.push(next ? `/arcade/trust-trap/chat/${next}` : '/arcade/trust-trap/library'); };

  useKeys({
    '1': () => choose(0), '2': () => choose(1), '3': () => choose(2), '4': () => choose(3),
    h: () => { if (deciding) dispatch({ type: 'toggleHint' }); },
    ' ': advance, Enter: advance,
    Escape: () => setPaused(true),
  }, !overlayOpen && phase.kind !== 'spotted' && phase.kind !== 'done');
  useKeys({ r: () => dispatch({ type: 'tryAgain' }), Enter: () => dispatch({ type: 'continue' }) }, !overlayOpen && phase.kind === 'spotted');
  const playAgain = () => { play('whoosh'); onRestart(); };
  useKeys({ Enter: goNext, ' ': goNext, r: playAgain }, !overlayOpen && result !== null && reportReady && badgesDone);

  const report = result ? reportView(result.report, result.synced) : null;
  const stageFx = result ? reportStage(result.report) : null;

  return (
    <Screen
      hud={
        <HudBar
          left={<>
            <BackButton label="Inbox" href="/arcade/trust-trap" /><HudDivider />
            <Avatar id={content.id} size={48} ring="yellow" />
            <h1 className="text-[32px] font-extrabold">{content.name}</h1>
            <HudPill tone="outline">{content.app}</HudPill>
            <HudPill tone="sky">Easy</HudPill>
          </>}
          right={<><StreakMeter value={s.streak} /><CoinChip /><SoundButton /><PauseButton onClick={() => setPaused(true)} /></>}
        />
      }
      stage={
        <div className="relative h-full w-full" onClick={advance}>
          <Backdrop id={content.backdrop} />
          <div className="absolute left-[120px] top-[60px] flex h-5 w-[620px] overflow-hidden rounded-full bg-[#6F5BE0]" role="progressbar" aria-label="Chat progress" aria-valuemin={0} aria-valuemax={4} aria-valuenow={decisionsResolved(s)}>
            <div className="h-full rounded-full bg-[#2EC4B6] transition-[width] duration-500" style={{ width: `${(decisionsResolved(s) / 4) * 100}%` }} />
          </div>
          {phase.kind === 'decide' && (
            <button type="button" aria-keyshortcuts="H" aria-expanded={s.hintOpen}
              onClick={(e) => { e.stopPropagation(); dispatch({ type: 'toggleHint' }); }}
              className="arc-focus absolute right-[24px] top-[20px] flex h-14 items-center gap-2 rounded-2xl border-2 border-sky bg-white px-5 text-xl font-bold text-navy shadow-md">
              <Avatar id="arc" size={34} />{COPY.needHint}
            </button>
          )}
          {stageFx === 'shield-wall' && (
            <div className="arc-fade absolute bottom-[24px] left-[24px] h-[600px] w-[400px] rounded-[48px] border-4 border-sky bg-[rgba(150,194,255,.28)] shadow-[0_0_40px_rgba(150,194,255,.6)]" aria-hidden="true" />
          )}
          <div className="absolute bottom-[40px] left-[40px]">
            <Character id={content.id} expression={stageFx === 'shield-wall' ? 'surprised' : look.expression} talking={look.talking && !typing} pose={phase.kind === 'done' && content.safe ? 'wave' : 'stand'} height={680} />
          </div>
          {s.hintOpen && decision && (
            <div className="absolute right-[24px] top-[96px] flex items-start gap-2">
              <ArcBubble tail="right" className="!relative w-[400px]">{decision.hint}</ArcBubble>
              <Arc expression="tip" pose="point" height={130} />
            </div>
          )}
          {phase.kind === 'feedback' && decision && (
            <div className="absolute right-[24px] top-[96px] flex items-start gap-3" onClick={(e) => e.stopPropagation()}>
              <CreamCard className="arc-pop w-[440px] p-6">
                <p className="text-[24px] font-semibold leading-snug text-ink">{decision.options[phase.action].feedback}</p>
                <div className="mt-4 flex justify-end"><KidButton keyHint="Enter" onClick={advance}>{COPY.next}</KidButton></div>
              </CreamCard>
              <Arc expression="happy" pose={phase.outcome === 'smart' ? 'thumbs' : 'stand'} height={140} />
            </div>
          )}
          {report?.endTag && <span className="absolute left-[224px] top-[176px] -translate-x-1/2 whitespace-nowrap rounded-full bg-navy px-5 py-2 text-xl font-bold text-white">🔒 {report.endTag.replace(/^🔒\s*/, '')}</span>}
          {stageFx && (
            <div className="absolute bottom-[8px] left-[430px]" aria-hidden="true">
              <Arc pose={stageFx === 'shield-wall' ? 'wave' : 'thumbs'} height={240} />
              {stageFx === 'shield-wall' && <span className="arc-pulse absolute -right-2 top-2 text-[32px] text-arc-amber">✦</span>}
            </div>
          )}
          {npc && phase.kind !== 'done' && !s.hintOpen && phase.kind !== 'feedback' && (
            <SpeechBox name={content.name} accent={content.accent} text={typing ? '…' : npc.text} more={canAdvance} />
          )}
        </div>
      }
      panel={<ChatPanel content={content} s={s} typingId={typingId} deciding={deciding} tried={tried} onChoose={choose} />}
      overlay={
        <>
          {phase.kind === 'spotted' && <SpottedCard content={content} s={s} onTryAgain={() => dispatch({ type: 'tryAgain' })} onContinue={() => dispatch({ type: 'continue' })} />}
          {phase.kind === 'done' && report && (
            <ReportCard report={report} safe={content.safe} saved={saved} next={next !== null} onNext={goNext} onPlayAgain={playAgain} onInbox={() => router.push('/arcade/trust-trap')} focus={reportReady && badgesDone && !overlayOpen} />
          )}
          {badgeOpen && result && (
            <BadgePopup id={result.report.newBadges[badgeIdx]!} onClose={() => {
              const n = badgeIdx + 1;
              setBadgeIdx(n);
              if (n < badgeCount) play('badge');
            }} onSeeAll={() => router.push('/arcade/badges')} />
          )}
          {paused && !howTo && <PausePanel mode="pause" onClose={() => setPaused(false)} onHowTo={() => setHowTo(true)} />}
          {howTo && <HowToPlay onClose={() => setHowTo(false)} />}
        </>
      }
    />
  );
}

function SpeechBox({ name, accent, text, more }: { name: string; accent: string; text: string; more: boolean }) {
  return (
    <div className="absolute bottom-[32px] right-[32px] w-[540px] rounded-[28px] border border-arc-border bg-arc-cream px-8 pb-5 pt-9 shadow-[0_16px_32px_rgba(11,26,58,.3)]">
      <span className="absolute -top-5 left-8 rounded-full px-5 py-1.5 text-2xl font-bold text-white" style={{ background: accent }}>{name}</span>
      <p key={text} className="arc-bubble-in text-[28px] font-semibold leading-snug text-ink">{text}</p>
      {more && <p className="mt-3 text-right text-xl font-semibold text-[#7A5430]">{COPY.tapToContinue}</p>}
    </div>
  );
}

function Bubble({ item, content }: { item: TranscriptItem; content: ChatContent }) {
  switch (item.kind) {
    case 'npc': return (
      <div className="arc-bubble-in flex items-end gap-3">
        <Avatar id={content.id} size={44} />
        <p className="max-w-[380px] rounded-[20px] rounded-bl-md bg-[#F1F5FB] px-5 py-3 text-xl font-medium text-ink">{item.text}</p>
      </div>
    );
    case 'me': return <p className="arc-bubble-in ml-auto max-w-[380px] rounded-[20px] rounded-br-md bg-arc-btn px-5 py-3 text-xl font-semibold text-white">{item.text}</p>;
    case 'draft': return (
      <div className="arc-bubble-in ml-auto flex max-w-[380px] flex-col items-end opacity-60">
        <p className="rounded-[20px] border-2 border-dashed border-sky bg-white px-5 py-3 text-xl font-medium text-ink">{item.text}</p>
        <span className="mt-1 text-base font-semibold text-arc-muted">{COPY.notSent}</span>
      </div>
    );
    case 'pill': return <p className="arc-bubble-in mx-auto rounded-full border border-[#C9DDFF] bg-arc-soft-sky px-5 py-2 text-lg font-semibold text-navy">{item.text}</p>;
    case 'arc': return (
      <p className="arc-bubble-in mx-auto flex max-w-[440px] items-center gap-3 rounded-2xl border border-arc-border bg-arc-cream px-4 py-2 text-lg font-semibold text-ink">
        <Avatar id="arc" size={32} /><span>{item.text}</span>
      </p>
    );
  }
}

function ChatPanel({ content, s, typingId, deciding, tried, onChoose }: {
  content: ChatContent; s: ChatState; typingId: string | null; deciding: boolean; tried: string[]; onChoose: (i: number) => void;
}) {
  const log = useRef<HTMLDivElement>(null);
  const items = s.transcript.filter((i) => i.id !== typingId);
  useEffect(() => { log.current?.scrollTo({ top: log.current.scrollHeight, behavior: 'smooth' }); }, [items.length, typingId]);
  return (
    <div className="flex h-full flex-col px-8 pb-6 pt-5">
      <div className="flex items-center gap-3 border-b border-[#E3EAF5] pb-4">
        <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-arc-soft-sky text-primary"><Icon name="chat" size={26} /></span>
        <h2 className="flex-1 text-[28px] font-extrabold text-navy">{content.app} Chat</h2>
        <span className="text-xl font-semibold text-emerald-700">Online</span>
        <Avatar id={content.id} size={52} online />
      </div>
      <div ref={log} role="log" aria-live="polite" aria-label={`Chat with ${content.name}`} className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto py-4 pr-1 [scrollbar-color:#D5E3F7_transparent] [scrollbar-width:thin]">
        <div className="flex items-center gap-3 text-base font-bold tracking-wider text-arc-muted"><span className="h-px flex-1 bg-[#E3EAF5]" />TODAY<span className="h-px flex-1 bg-[#E3EAF5]" /></div>
        {items.map((i) => <Bubble key={i.id} item={i} content={content} />)}
        {typingId && (
          <div className="flex items-end gap-3" aria-label={`${content.name} is typing`}>
            <Avatar id={content.id} size={44} />
            <span className="flex gap-1.5 rounded-[20px] bg-[#F1F5FB] px-5 py-4">
              {[0, 1, 2].map((d) => <span key={d} className="arc-dot block h-2.5 w-2.5 rounded-full bg-arc-muted" style={{ animationDelay: `${d * 150}ms` } as CSSProperties} />)}
            </span>
          </div>
        )}
      </div>
      <div className="border-t border-[#E3EAF5] pt-4">
        <p className="mb-3 text-xl font-bold text-navy">{COPY.decidePrompt}</p>
        <div className="flex flex-col gap-3">
          {TRUST_TRAP_ACTIONS.map((a, i) => (
            <ActionButton key={a} action={a} keyNum={i + 1} disabled={!deciding || tried.includes(a)} onClick={() => onChoose(i)} />
          ))}
        </div>
      </div>
    </div>
  );
}

/** Right-panel scrim + a cream card over the stage/panel seam. */
function SeamCard({ label, children, arc = 'happy' }: { label: string; children: ReactNode; arc?: 'happy' | 'watch-out' | 'cheer' }) {
  return (
    <>
      <div className="arc-fade absolute bottom-0 right-0 top-[76px] z-30 w-[576px] backdrop-blur-[4px]" style={{ background: 'rgba(22,58,122,.55)' }} />
      <div role="dialog" aria-modal="true" aria-label={label} className="arc-pop absolute left-[780px] top-[150px] z-40 w-[620px]">
        <div className="absolute -left-16 -top-16 z-10">
          <Arc expression={arc === 'cheer' ? 'happy' : arc} pose={arc === 'cheer' ? 'cheer' : 'stand'} height={150} />
        </div>
        <CreamCard className="relative px-10 pb-8 pt-10">{children}</CreamCard>
      </div>
    </>
  );
}

function SpottedCard({ content, s, onTryAgain, onContinue }: { content: ChatContent; s: ChatState; onTryAgain: () => void; onContinue: () => void }) {
  const btn = useRef<HTMLButtonElement>(null);
  useDialogFocus(btn);
  if (s.phase.kind !== 'spotted') return null;
  const v = spottedView(content.id, s.beat, s.phase.action);
  const gentle = s.phase.variant === 'gentle';
  return (
    <SeamCard label={v.title} arc={gentle ? 'happy' : 'watch-out'}>
      <h2 className="flex items-center gap-3 pl-12 text-[44px] font-extrabold text-ink">{v.title}<span className="text-primary"><Icon name={gentle ? 'smile' : 'magnifier'} size={36} /></span></h2>
      <div className="mt-5 flex items-start gap-4 rounded-3xl border border-[#E6D6BC] bg-white p-5">
        <Avatar id={content.id} size={56} />
        <p className="text-[24px] font-medium leading-snug text-ink"><Highlight text={v.quote} phrase={v.highlight} /></p>
      </div>
      <div className="mt-5 flex flex-wrap items-center gap-3">
        {gentle ? <Chip check>{COPY.safeChip.replace(/\s*✓$/, '')}</Chip> : (
          <>
            {v.tags[0] && <span className="flex items-center gap-2 rounded-full border-2 border-arc-amber bg-arc-amber-soft px-5 py-2 text-[26px] font-extrabold text-ink"><Icon name="lock" size={26} />{v.tags[0]}</span>}
            {v.tags.slice(1).map((t) => <Chip key={t}>+ {t}</Chip>)}
          </>
        )}
      </div>
      <p className="mt-4 text-[24px] font-medium leading-snug text-ink">{v.body}</p>
      <p className="mt-4 text-xl font-semibold text-arc-muted">{COPY.nextTime}</p>
      <div className="mt-2 flex gap-3">{v.tryList.slice(0, 2).map((a) => <ActionPill key={a} action={a} />)}</div>
      <div className="mt-6 grid grid-cols-2 gap-4">
        <KidButton keyHint="R" onClick={onTryAgain}>{COPY.tryAgain} <Icon name="retry" size={24} /></KidButton>
        <KidButton ref={btn} variant="secondary" keyHint="Enter" onClick={onContinue}>{COPY.continue} ▸</KidButton>
      </div>
    </SeamCard>
  );
}

function ReportCard({ report, safe, saved, next, onNext, onPlayAgain, onInbox, focus }: {
  report: ReturnType<typeof reportView>; safe: boolean; saved: boolean; next: boolean; onNext: () => void; onPlayAgain: () => void; onInbox: () => void; focus: boolean;
}) {
  const btn = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (focus) btn.current?.focus({ preventScroll: true }); }, [focus]);
  const R = COPY.report;
  return (
    <>
      <div className="pointer-events-none absolute inset-0 z-30"><Confetti /></div>
      <div className="arc-fade absolute bottom-0 right-0 top-[76px] z-30 w-[576px] backdrop-blur-[4px]" style={{ background: 'rgba(22,58,122,.55)' }} />
      <div role="dialog" aria-modal="true" aria-label={report.title} className="arc-pop absolute bottom-[40px] left-[790px] z-40 w-[600px]">
        <CreamCard className="relative px-10 pb-8 pt-8">
          <h2 className="flex items-center gap-3 text-[52px] font-extrabold leading-tight text-ink">
            {report.title}<span className="text-primary"><Icon name={safe ? 'smile' : 'shield-check'} size={48} /></span>
          </h2>
          <p className="mt-1 text-[28px] font-medium text-arc-muted">{report.subtitle}</p>
          <div className="mt-5 flex flex-wrap gap-3">
            {report.chips.map((c) => safe
              ? <span key={c.label} className="flex items-center gap-2 rounded-full border-2 border-[#9ED9B5] bg-[#E6F7EC] px-4 py-1.5 text-[22px] font-extrabold text-ink">{c.label.replace(/\s*✓$/, '')}<span className="text-emerald-700">✓</span></span>
              : <span key={c.label} className="flex items-center gap-2 rounded-full border-2 border-arc-amber bg-arc-amber-soft px-4 py-1.5 text-[22px] font-extrabold text-ink">{c.label.replace(/\s*✓$/, '')}<span className="text-emerald-700">✓</span></span>)}
          </div>
          <div className="mt-6 grid grid-cols-3 divide-x divide-[#E6D6BC] rounded-3xl bg-white py-5 text-center">
            <Stat value={`+${saved ? report.coins : 0}`} label="Shield Coins" coin />
            <Stat value={`${report.streak}/5`} label="Trust Streak" />
            <Stat value={`${report.smart}/4`} label="Smart choices" />
          </div>
          <p className="mt-5 flex items-center gap-2 text-2xl font-semibold text-navy" role="status">
            {!saved
              ? <><span className="text-primary"><Icon name="info" size={24} /></span>{R.notSaved}</>
              : report.synced
                ? <><span className="text-emerald-700"><Icon name="check" size={24} /></span>{report.syncLine.replace(/^✓\s*/, '')}</>
                : <><span className="text-primary"><Icon name="info" size={24} /></span>{report.syncLine}</>}
          </p>
          <div className="mt-6 grid grid-cols-2 gap-4">
            <KidButton ref={btn} keyHint="Enter" className="col-span-2" onClick={onNext}>{next ? R.nextChat : R.library}</KidButton>
            <KidButton variant="secondary" keyHint="R" onClick={onPlayAgain}><Icon name="retry" size={24} />{R.playAgain}</KidButton>
            <KidButton variant="secondary" onClick={onInbox}>{R.inbox}</KidButton>
          </div>
        </CreamCard>
      </div>
      {saved && (
        <div className="pointer-events-none absolute left-[880px] top-[560px] z-50" aria-hidden="true">
          {Array.from({ length: 6 }, (_, i) => (
            <span key={i} className="arc-coin-fly absolute text-[#E08A00]" style={{ animationDelay: `${i * 80}ms`, '--tx': `${330 - i * 6}px`, '--ty': '-530px', '--mx': `${60 + i * 10}px`, '--my': '-360px' } as CSSProperties}>
              <Icon name="coin" size={30} />
            </span>
          ))}
        </div>
      )}
    </>
  );
}

function Stat({ value, label, coin = false }: { value: string; label: string; coin?: boolean }) {
  return (
    <div className="flex flex-col items-center">
      <span className="flex items-center gap-1 font-mono text-[52px] font-bold leading-tight text-ink">{coin && <span className="text-[#E08A00]"><Icon name="coin" size={40} /></span>}{value}</span>
      <span className="text-[22px] font-semibold text-arc-muted">{label}</span>
    </div>
  );
}

function BadgePopup({ id, onClose, onSeeAll }: { id: Parameters<typeof badgeById>[0]; onClose: () => void; onSeeAll: () => void }) {
  const btn = useRef<HTMLButtonElement>(null);
  useDialogFocus(btn);
  // Ignore key presses and clicks for the first 700 ms, so a tap meant for the chat can't close the pop-up unseen.
  const [armed, setArmed] = useState(false);
  useEffect(() => { setArmed(false); const t = setTimeout(() => setArmed(true), 700); return () => clearTimeout(t); }, [id]);
  const close = () => { if (armed) onClose(); };
  useKeys({ Enter: close, Escape: close });
  const b = badgeById(id);
  const P = COPY.badgePopup;
  return (
    <>
    <Dialog label={`${P.pill} ${b.name}`} scrim="rgba(11,26,58,.75)">
      <div className="relative">
        <svg viewBox="-400 -400 800 800" width={800} height={800} className="arc-spin pointer-events-none absolute left-1/2 top-1/2 -ml-[400px] -mt-[400px]" aria-hidden="true">
          {Array.from({ length: 12 }, (_, i) => <path key={i} d="M0 0 L-60 -400 L60 -400 Z" fill="#FFFFFF" opacity={0.15} transform={`rotate(${i * 30})`} />)}
        </svg>
        <div className="pointer-events-none absolute -left-[260px] bottom-0" aria-hidden="true"><Arc pose="cheer" height={220} /></div>
        <CreamCard className="relative flex w-[520px] flex-col items-center px-10 pb-8 pt-8 text-center">
          <span className="rounded-full bg-sky px-5 py-1.5 text-xl font-bold text-navy">{P.pill}</span>
          <div className="my-3"><BadgeMedal id={id} earned size={200} /></div>
          <h2 className="text-[40px] font-extrabold text-ink">{b.name}</h2>
          <p className="mt-1 text-[22px] font-medium text-arc-muted">{b.popupLine}</p>
          <span className="mt-4 flex items-center gap-2 rounded-full bg-arc-amber px-5 py-1.5 font-mono text-xl font-bold text-ink"><Icon name="coin" size={22} />{P.bonus}</span>
          <KidButton ref={btn} keyHint="Enter" className="mt-6 w-full" onClick={close}>{P.button}</KidButton>
          <button type="button" onClick={onSeeAll} className="arc-focus mt-3 rounded-lg text-xl font-bold text-primary underline-offset-4 hover:underline">{P.seeAll}</button>
        </CreamCard>
      </div>
    </Dialog>
    </>
  );
}
