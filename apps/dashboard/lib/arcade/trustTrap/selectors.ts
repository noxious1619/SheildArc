import {
  completedChats, displayDayStreak, isChatUnlocked, outcomeOf,
  TRUST_TRAP_ACTIONS, TRUST_TRAP_BADGE_IDS, TRUST_TRAP_BADGE_NAMES, TRUST_TRAP_CHAT_IDS, TRUST_TRAP_CHAT_TACTICS, TRUST_TRAP_CHATS,
  TRUST_TRAP_KEY, TRUST_TRAP_TACTIC_IDS, TRUST_TRAP_TACTIC_NAMES,
  type ArcadeSnapshot, type TrustTrapAction, type TrustTrapActivity, type TrustTrapBadgeId, type TrustTrapChatId,
  type TrustTrapRunReport, type TrustTrapState, type TrustTrapTacticId,
} from '@shieldarc/shared';
import { timeAgo } from '../../controlRoom';
import type { IconName } from '../types';
import { CHATS, GENTLE_TITLE, SPOTTED_TITLE } from './content';
import { COPY } from './copy';
import { tacticById } from './tactics';

// View models for every screen and the parent card (spec 03 §6.4). Pure: `now` and `todayKey` are passed in.

export type InboxStatus = 'done' | 'new' | 'locked';
export interface InboxRow { chatId: TrustTrapChatId; name: string; app: string; preview: string; status: InboxStatus; bestSmart: number; bestCoins: number }

const isDone = (st: TrustTrapState, id: TrustTrapChatId) => (st.chats[id]?.completions ?? 0) > 0;

export function inboxRows(snap: ArcadeSnapshot): InboxRow[] {
  const st = snap.trustTrap;
  return TRUST_TRAP_CHAT_IDS.map((chatId) => {
    const c = CHATS[chatId];
    const p = st.chats[chatId];
    const status: InboxStatus = isDone(st, chatId) ? 'done' : isChatUnlocked(st, chatId) ? 'new' : 'locked';
    return { chatId, name: c.name, app: c.app, preview: c.preview, status, bestSmart: p?.bestSmart ?? 0, bestCoins: p?.bestCoins ?? 0 };
  });
}

/** `defaultSelected` = the first unfinished unlocked chat, else 'zap'. */
export function inboxSummary(snap: ArcadeSnapshot): { done: number; total: 5; found: number; defaultSelected: TrustTrapChatId } {
  const st = snap.trustTrap;
  const first = TRUST_TRAP_CHAT_IDS.find((id) => !isDone(st, id) && isChatUnlocked(st, id));
  return { done: completedChats(st).length, total: 5, found: st.foundTactics.length, defaultSelected: first ?? 'zap' };
}

/** The next unfinished, unlocked chat after `after` in chat order (wrapping), or null (→ "Trap Library ▸"). */
export function nextChatId(state: TrustTrapState, after: TrustTrapChatId): TrustTrapChatId | null {
  const start = TRUST_TRAP_CHAT_IDS.indexOf(after);
  for (let k = 1; k < TRUST_TRAP_CHAT_IDS.length; k++) {
    const id = TRUST_TRAP_CHAT_IDS[(start + k) % TRUST_TRAP_CHAT_IDS.length]!;
    if (!isDone(state, id) && isChatUnlocked(state, id)) return id;
  }
  return null;
}

export function hubTrustTrapCard(snap: ArcadeSnapshot): { status: 'new' | 'progress' | 'complete'; done: number; lastPlayed: boolean } {
  const done = completedChats(snap.trustTrap).length;
  const status = done === 0 ? 'new' : done >= TRUST_TRAP_CHAT_IDS.length ? 'complete' : 'progress';
  return { status, done, lastPlayed: snap.profile.lastGameId === 'trust-trap' };
}

export function hubPanel(snap: ArcadeSnapshot, todayKey: string): {
  firstVisit: boolean; score: number; dayStreak: number; badgeCount: number; slots: Array<{ badgeId: TrustTrapBadgeId; earned: boolean }>;
} {
  const st = snap.trustTrap;
  return {
    firstVisit: completedChats(st).length === 0,
    score: Math.round(snap.profile.safetyLiteracyScore),
    dayStreak: displayDayStreak(snap.profile, todayKey),
    badgeCount: st.badges.length,
    slots: TRUST_TRAP_BADGE_IDS.map((badgeId) => ({ badgeId, earned: st.badges.includes(badgeId) })),
  };
}

export interface LibraryCard { tacticId: TrustTrapTacticId; found: boolean; recognised: boolean; chatId: TrustTrapChatId; chatLocked: boolean }
/** 9 cards in tactic order. */
export function libraryCards(state: TrustTrapState): LibraryCard[] {
  return TRUST_TRAP_TACTIC_IDS.map((tacticId) => {
    const chatId = tacticById(tacticId).chatId;
    return {
      tacticId, chatId,
      found: state.foundTactics.includes(tacticId),
      recognised: state.recognisedTactics.includes(tacticId),
      chatLocked: !isChatUnlocked(state, chatId),
    };
  });
}

export interface ReportView {
  title: string; subtitle: string;
  chips: Array<{ label: string; icon: IconName; check: boolean }>;
  coins: number; streak: number; smart: number;
  endTag: string | null; syncLine: string; synced: boolean;
}
export function reportView(report: TrustTrapRunReport, synced: boolean): ReportView {
  const chat = CHATS[report.chatId];
  const safe = report.outcome === 'safe-chat';
  const chips = safe
    ? [{ label: COPY.report.safeChip, icon: 'smile' as IconName, check: false }]
    : TRUST_TRAP_CHAT_TACTICS[report.chatId].map((t) => ({ label: TRUST_TRAP_TACTIC_NAMES[t], icon: tacticById(t).icon, check: report.recognised.includes(t) }));
  const endTag = safe ? null
    : report.endAction === 'block' ? COPY.report.tagBlocked
    : report.endAction === 'tell-adult' ? COPY.report.tagTold
    : COPY.report.tagArc; // null (Arc closed it) or an okay verify/reply at the end
  return {
    title: safe ? COPY.report.safeTitle : COPY.report.trapTitle,
    subtitle: chat.reportSubtitle,
    chips,
    coins: report.coinsEarned,
    streak: Math.min(report.trustStreak, 5),
    smart: report.smartChoices,
    endTag,
    syncLine: synced ? COPY.report.synced : COPY.report.offline,
    synced,
  };
}

/** The stage effect for the report: shield wall unless the child told an adult; never in safe chats. */
export function reportStage(report: TrustTrapRunReport): 'shield-wall' | 'thumbs-up' | 'safe' {
  if (report.outcome === 'safe-chat') return 'safe';
  return report.endAction === 'tell-adult' ? 'thumbs-up' : 'shield-wall';
}

export interface SpottedView { title: string; quote: string; highlight?: string; tags: string[]; body: string; tryList: TrustTrapAction[] }
/** The Trap Spotted (trap chat) or gentle (safe chat) card for a miss. `tags[0]` is the primary tactic, any second the "+ Name" chip. */
export function spottedView(chatId: TrustTrapChatId, decision: number, action: TrustTrapAction): SpottedView {
  const chat = CHATS[chatId];
  const beat = chat.beats[decision]!;
  const lastNpc = [...beat.lines].reverse().find((l) => l.from === 'npc')!;
  return {
    title: chat.safe ? beat.decision.missTitle ?? GENTLE_TITLE : SPOTTED_TITLE,
    quote: lastNpc.text,
    ...(beat.decision.highlight ? { highlight: beat.decision.highlight } : {}),
    tags: TRUST_TRAP_KEY[chatId][decision]!.tactics.map((t) => TRUST_TRAP_TACTIC_NAMES[t]),
    body: beat.decision.options[action].feedback,
    tryList: TRUST_TRAP_ACTIONS.filter((a) => outcomeOf(chatId, decision, a) === 'smart'),
  };
}

const END_PHRASE: Record<string, string> = { block: 'blocked & reported', 'tell-adult': 'told a trusted adult' };
export function activityText(a: TrustTrapActivity): { text: string; tag: string | null } {
  if (a.kind === 'badge') return { text: `Badge earned — ${TRUST_TRAP_BADGE_NAMES[a.badgeId]}`, tag: null };
  const chat = TRUST_TRAP_CHATS[a.chatId];
  if (a.outcome === 'safe-chat') return { text: `${chat.name} · ${chat.app} — Safe chat, ${a.smartChoices}/4 smart choices`, tag: null };
  const phrase = (a.endAction && END_PHRASE[a.endAction]) ?? 'with a hint from Arc';
  const tactic = a.recognised[0] ?? TRUST_TRAP_CHAT_TACTICS[a.chatId][0];
  return { text: `${chat.name} · ${chat.app} — Trap shut down, ${phrase}`, tag: tactic ? TRUST_TRAP_TACTIC_NAMES[tactic] : null };
}

export interface ParentView {
  played: boolean;
  /** "Easy Mode · Ages 8–12 · Last played 12m ago" | "… · Not played yet" */
  subtitle: string;
  /** null → "—" */
  score: number | null; chatsDone: number | null; tacticsRecognised: number | null; lastSmart: number | null;
  /** Show ≤ 3, then "+n more". */
  recognisedChips: string[]; recognisedMore: number;
  /** All 9 minus recognised; show ≤ 2, then "+n more". */
  practiseChips: string[]; practiseMore: number;
  recent: Array<{ icon: { chatId: TrustTrapChatId } | { badgeId: TrustTrapBadgeId }; text: string; tag: string | null; ago: string }>;
  coins: number; badgeCount: number;
  /** "180 Shield Coins · 1 badge" (empty string when not played). */
  footer: string;
}
const SUBTITLE = 'Easy Mode · Ages 8–12';
const lowerFirst = (s: string) => (s ? s[0]!.toLowerCase() + s.slice(1) : s);

export function parentView(snap: ArcadeSnapshot | null, now: number): ParentView {
  const st = snap?.trustTrap;
  const done = st ? completedChats(st).length : 0;
  if (!snap || !st || done === 0) {
    return {
      played: false, subtitle: `${SUBTITLE} · Not played yet`,
      score: null, chatsDone: null, tacticsRecognised: null, lastSmart: null,
      recognisedChips: [], recognisedMore: 0, practiseChips: [], practiseMore: 0, recent: [],
      coins: snap?.profile.shieldCoins ?? 0, badgeCount: st?.badges.length ?? 0, footer: '',
    };
  }
  const recognised = TRUST_TRAP_TACTIC_IDS.filter((t) => st.recognisedTactics.includes(t)).map((t) => TRUST_TRAP_TACTIC_NAMES[t]);
  const practise = TRUST_TRAP_TACTIC_IDS.filter((t) => !st.recognisedTactics.includes(t)).map((t) => TRUST_TRAP_TACTIC_NAMES[t]);
  const ago = st.lastPlayedAt ? lowerFirst(timeAgo(st.lastPlayedAt, now)) : '';
  const badgeCount = st.badges.length;
  const coins = snap.profile.shieldCoins;
  return {
    played: true,
    subtitle: ago ? `${SUBTITLE} · Last played ${ago}` : SUBTITLE,
    score: st.literacyScore,
    chatsDone: done,
    tacticsRecognised: st.recognisedTactics.length,
    lastSmart: st.lastChatId ? st.chats[st.lastChatId]?.lastSmart ?? null : null,
    recognisedChips: recognised.slice(0, 3), recognisedMore: Math.max(0, recognised.length - 3),
    practiseChips: practise.slice(0, 2), practiseMore: Math.max(0, practise.length - 2),
    recent: st.recent.slice(0, 3).map((a) => ({
      icon: a.kind === 'badge' ? { badgeId: a.badgeId } : { chatId: a.chatId },
      ...activityText(a),
      ago: timeAgo(a.at, now),
    })),
    coins, badgeCount,
    footer: `${coins} Shield Coins · ${badgeCount} ${badgeCount === 1 ? 'badge' : 'badges'}`,
  };
}
