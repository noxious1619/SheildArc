'use client';
import { useState } from 'react';
import { STARTERS } from '@/lib/arcade/trustTrap/starters';
import { parentView } from '@/lib/arcade/trustTrap/selectors';
import { useShieldSocket } from '@/lib/ws';
import { BadgeMedal } from './arcade/art/BadgeMedal';
import { Avatar } from './arcade/art/Character';
import { Icon } from './arcade/art/Icon';
import { useNow } from './useNow';

/** Parent Control Room card: Safety Arcade · Trust Trap. Adult style; tactic tags Soft Sky (amber means "High" here). */
export function TrustTrapCard() {
  const { arcade, trustTrap, connected } = useShieldSocket();
  const now = useNow(30_000);
  const v = parentView(arcade && trustTrap ? { profile: arcade, trustTrap } : null, now);
  const [starter, setStarter] = useState(0);

  const metric = (value: number | null, suffix: string, label: string, bar?: number) => (
    <div className="flex flex-col gap-1 @[560px]:px-5 @[560px]:first:pl-0">
      <div className="flex items-baseline gap-1">
        <span className={`text-4xl font-semibold tracking-tight ${value === null ? 'text-ink/25' : 'text-ink'}`}>{value === null ? '—' : value}</span>
        {value !== null && <span className="text-lg text-ink/60">{suffix}</span>}
      </div>
      <span className="text-sm text-ink/70">{label}</span>
      {bar !== undefined && <div className="mt-1 h-1 rounded-full bg-ink/10"><div className="h-full rounded-full bg-primary" style={{ width: `${bar}%` }} /></div>}
    </div>
  );

  return (
    <section className="@container rounded-3xl bg-white p-6 text-ink" aria-labelledby="tt-card-title">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#EAF2FF] text-primary"><Icon name="chat" size={22} /></span>
          <div>
            <h2 id="tt-card-title" className="whitespace-nowrap text-xl font-semibold tracking-tight">Safety Arcade · Trust Trap</h2>
            <p className="text-sm text-ink/60">{v.subtitle}</p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <span role="status" className="inline-flex whitespace-nowrap items-center gap-2 rounded-full border border-ink/10 px-3 py-1.5 text-sm font-medium">
            <span className={`h-2 w-2 rounded-full ${connected ? 'bg-emerald-500' : 'bg-ink/30'}`} />
            {connected ? 'Synced <1s · Local' : 'Offline · showing last sync'}
          </span>
          <a href="/arcade" target="_blank" rel="noopener" aria-label="Open the Safety Arcade"
            className="flex h-9 w-9 items-center justify-center rounded-full bg-canvas text-ink hover:bg-canvas/70">
            <Icon name="arrow-up-right" size={18} />
          </a>
        </div>
      </header>

      <div className="mt-5 grid grid-cols-2 gap-x-5 gap-y-4 rounded-2xl @[560px]:grid-cols-4 @[560px]:gap-0 @[560px]:divide-x @[560px]:divide-ink/10 bg-canvas px-5 py-4">
        {metric(v.score, '/100', 'Safety Literacy Score', v.score ?? 0)}
        {metric(v.chatsDone, '/5', 'Chats completed')}
        {metric(v.tacticsRecognised, '/9', 'Tactics recognised')}
        {metric(v.lastSmart, '/4', 'Smart choices (last chat)')}
      </div>

      {v.played ? (
        <>
          <div className="mt-5 grid grid-cols-1 gap-6 @[560px]:grid-cols-2">
            <div>
              <h3 className="text-sm text-ink/70">Recognised</h3>
              <div className="mt-2 flex flex-wrap gap-2">
                {v.recognisedChips.length === 0 && <span className="text-sm text-ink/50">None yet</span>}
                {v.recognisedChips.map((c) => <span key={c} className="rounded-full bg-[#EAF2FF] px-3 py-1 text-sm text-navy">{c} ✓</span>)}
                {v.recognisedMore > 0 && <span className="rounded-full bg-[#EAF2FF] px-3 py-1 text-sm text-navy">+{v.recognisedMore} more</span>}
              </div>
            </div>
            <div>
              <h3 className="text-sm text-ink/70">Still to practise</h3>
              <div className="mt-2 flex flex-wrap gap-2">
                {v.practiseChips.map((c) => <span key={c} className="rounded-full bg-canvas px-3 py-1 text-sm text-ink">{c}</span>)}
                {v.practiseMore > 0 && <span className="rounded-full bg-canvas px-3 py-1 text-sm text-ink/60">+{v.practiseMore} more</span>}
              </div>
            </div>
          </div>
          <h3 className="mt-5 text-sm text-ink/70">Recent</h3>
          <ul className="mt-2 flex flex-col gap-2">
            {v.recent.map((r, i) => (
              <li key={i} className="flex items-center gap-3 rounded-2xl bg-canvas px-4 py-2.5">
                {'chatId' in r.icon ? <Avatar id={r.icon.chatId} size={32} /> : <BadgeMedal id={r.icon.badgeId} earned size={28} />}
                <span className="flex-1 text-sm">{r.text}</span>
                {r.tag && <span className="rounded-full bg-[#EAF2FF] px-3 py-0.5 text-sm text-navy">{r.tag}</span>}
                <span className="text-sm text-ink/60">{r.ago}</span>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <div className="mt-5 flex items-center gap-4 rounded-2xl border border-dashed border-ink/15 px-5 py-6">
          <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-canvas text-ink/60"><Icon name="retry" size={22} /></span>
          <div>
            <p className="font-medium">No Trust Trap chats yet</p>
            <p className="text-sm text-ink/60">When your child plays, the tactics they learn will show up here.</p>
          </div>
        </div>
      )}

      <div className="mt-5 flex items-center gap-4 rounded-2xl bg-[#EAF2FF] px-5 py-4">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white text-primary"><Icon name="chat" size={20} /></span>
        <div className="flex-1">
          <p className="text-sm font-medium text-navy">Talk about it</p>
          <p className="text-ink">&ldquo;{STARTERS[starter % STARTERS.length]}&rdquo;</p>
        </div>
        <button type="button" onClick={() => setStarter((n) => (n + 1) % STARTERS.length)} className="shrink-0 rounded-full px-3 py-1.5 text-sm font-semibold text-primary hover:bg-white">
          Next idea ▸
        </button>
      </div>

      <footer className="mt-4 flex items-center justify-between gap-4 text-sm text-ink/60">
        <span className="flex items-center gap-2"><Icon name="lock" size={16} />Practice chats are fictional. Nothing from your child&apos;s real chats is shown.</span>
        {v.footer && <span>{v.footer}</span>}
      </footer>
    </section>
  );
}
