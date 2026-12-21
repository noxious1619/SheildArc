import { outcomeOf, TRUST_TRAP_DECISIONS, type TrustTrapAction, type TrustTrapChatId } from '@shieldarc/shared';
import type { ChatContent, Expression, Line } from '../types';
import { blockPill, continueLine, practiceLine, TELL_PILL } from './content';

// The chat state machine (spec 03 §2.1–2.2, §6.3). Pure: no React, no clock, no randomness.

export type ChatPhase =
  | { kind: 'lines' }                                                          // waiting for "advance"
  | { kind: 'decide' }                                                         // buttons enabled
  | { kind: 'feedback'; action: TrustTrapAction; outcome: 'smart' | 'okay' }   // Arc toast + Next ▸
  | { kind: 'spotted'; action: TrustTrapAction; variant: 'trap' | 'gentle' }   // miss card
  | { kind: 'outro' }
  | { kind: 'done' };
export interface TranscriptItem { id: string; kind: 'npc' | 'me' | 'draft' | 'pill' | 'arc'; text: string }
export interface ChatState {
  chatId: TrustTrapChatId;
  /** 0–3 for the beats; 4 while the outro plays (and when done). */
  beat: number;
  /** Lines of the current beat (or of the outro) revealed. */
  shown: number;
  transcript: TranscriptItem[];
  attempts: TrustTrapAction[][];
  phase: ChatPhase;
  streak: number;
  hintOpen: boolean;
}
export type ChatEvent =
  | { type: 'advance' } | { type: 'choose'; action: TrustTrapAction } | { type: 'tryAgain' } | { type: 'continue' } | { type: 'toggleHint' };

const OUTRO = TRUST_TRAP_DECISIONS; // beat index used while the outro plays

function push(s: ChatState, kind: TranscriptItem['kind'], text: string): TranscriptItem[] {
  return [...s.transcript, { id: `b${s.beat}-${s.transcript.length}`, kind, text }];
}
const lineItem = (s: ChatState, line: Line) => push(s, line.from, line.text);

/** Opens beat `beat` (0–3) with its first line, or the outro, or finishes. */
function openBeat(s: ChatState, content: ChatContent, beat: number): ChatState {
  if (beat < TRUST_TRAP_DECISIONS) {
    const lines = content.beats[beat]!.lines;
    const next: ChatState = { ...s, beat, shown: 1, hintOpen: false };
    return { ...next, transcript: lineItem(next, lines[0]!), phase: lines.length > 1 ? { kind: 'lines' } : { kind: 'decide' } };
  }
  if (content.outro.length > 0) {
    const next: ChatState = { ...s, beat: OUTRO, shown: 1, hintOpen: false };
    return { ...next, transcript: lineItem(next, content.outro[0]!), phase: { kind: 'outro' } };
  }
  return { ...s, beat: OUTRO, shown: 0, hintOpen: false, phase: { kind: 'done' } };
}

export function startChat(content: ChatContent, startStreak: number): ChatState {
  const empty: ChatState = { chatId: content.id, beat: 0, shown: 0, transcript: [], attempts: [[], [], [], []], phase: { kind: 'lines' }, streak: startStreak, hintOpen: false };
  return openBeat(empty, content, 0);
}

const withoutDrafts = (t: TranscriptItem[]) => t.filter((i) => i.kind !== 'draft');

export function chatReducer(content: ChatContent): (s: ChatState, e: ChatEvent) => ChatState {
  return (s, e) => {
    const phase = s.phase;
    switch (e.type) {
      case 'advance': {
        if (phase.kind === 'lines') {
          const lines = content.beats[s.beat]!.lines;
          const shown = s.shown + 1;
          return { ...s, shown, transcript: lineItem(s, lines[s.shown]!), phase: shown >= lines.length ? { kind: 'decide' } : phase };
        }
        if (phase.kind === 'outro') {
          if (s.shown >= content.outro.length) return { ...s, phase: { kind: 'done' } };
          return { ...s, shown: s.shown + 1, transcript: lineItem(s, content.outro[s.shown]!) };
        }
        if (phase.kind === 'feedback') return openBeat(s, content, s.beat + 1);
        return s;
      }
      case 'choose': {
        if (phase.kind !== 'decide' || s.attempts[s.beat]!.includes(e.action)) return s;
        const action = e.action;
        const outcome = outcomeOf(s.chatId, s.beat, action);
        const attempts = s.attempts.map((a, i) => (i === s.beat ? [...a, action] : a));
        const option = content.beats[s.beat]!.decision.options[action];
        const pillText = action === 'block' ? blockPill(content.name) : TELL_PILL;
        if (outcome === 'miss') {
          return {
            ...s, attempts, streak: 0, hintOpen: false,
            transcript: push(s, 'draft', option.reply ?? pillText),
            phase: { kind: 'spotted', action, variant: content.safe ? 'gentle' : 'trap' },
          };
        }
        let transcript = option.reply !== undefined && (action === 'reply' || action === 'verify') ? push(s, 'me', option.reply) : push(s, 'pill', pillText);
        if (action === 'block' && !content.safe && s.beat < TRUST_TRAP_DECISIONS - 1) {
          transcript = push({ ...s, transcript }, 'arc', practiceLine(content.name));
        }
        return { ...s, attempts, transcript, hintOpen: false, streak: outcome === 'smart' ? s.streak + 1 : s.streak, phase: { kind: 'feedback', action, outcome } };
      }
      case 'tryAgain':
        if (phase.kind !== 'spotted') return s;
        return { ...s, transcript: withoutDrafts(s.transcript), phase: { kind: 'decide' } };
      case 'continue': {
        if (phase.kind !== 'spotted') return s;
        const cleared: ChatState = { ...s, transcript: withoutDrafts(s.transcript) };
        return openBeat({ ...cleared, transcript: push(cleared, 'arc', continueLine(content)) }, content, s.beat + 1);
      }
      case 'toggleHint':
        if (phase.kind !== 'decide') return s;
        return { ...s, hintOpen: !s.hintOpen };
    }
  };
}

/** Actions already tried at the current decision (disabled buttons). */
export function triedActions(s: ChatState): TrustTrapAction[] {
  return s.beat < TRUST_TRAP_DECISIONS ? [...s.attempts[s.beat]!] : [];
}

/** 0–4, for the stage progress bar. */
export function decisionsResolved(s: ChatState): number {
  if (s.phase.kind === 'outro' || s.phase.kind === 'done') return TRUST_TRAP_DECISIONS;
  return s.phase.kind === 'feedback' ? s.beat + 1 : s.beat;
}

/** The newest NPC line revealed so far (what the speech box shows). */
export function latestNpcLine(s: ChatState, content: ChatContent): Line | null {
  const revealed: Line[] = [];
  for (let b = 0; b < Math.min(s.beat, TRUST_TRAP_DECISIONS); b++) revealed.push(...content.beats[b]!.lines);
  if (s.beat < TRUST_TRAP_DECISIONS) revealed.push(...content.beats[s.beat]!.lines.slice(0, s.shown));
  else revealed.push(...content.outro.slice(0, s.shown));
  for (let i = revealed.length - 1; i >= 0; i--) if (revealed[i]!.from === 'npc') return revealed[i]!;
  return null;
}

/** The character's face on the stage. */
export function stageLook(s: ChatState, content: ChatContent): { expression: Expression; talking: boolean } {
  const p = s.phase;
  if (p.kind === 'spotted') return { expression: p.variant === 'trap' ? 'sly' : 'worried', talking: false };
  if (p.kind === 'feedback') {
    if (content.safe) return { expression: 'happy', talking: false };
    return { expression: p.action === 'block' ? 'surprised' : 'worried', talking: false };
  }
  if (p.kind === 'done') {
    if (content.safe) return { expression: 'happy', talking: false };
    const last = s.attempts[TRUST_TRAP_DECISIONS - 1]!;
    return { expression: last[last.length - 1] === 'block' ? 'surprised' : 'worried', talking: false };
  }
  const expression = latestNpcLine(s, content)?.expression ?? 'happy';
  const newest = s.transcript[s.transcript.length - 1];
  return { expression, talking: (p.kind === 'lines' || p.kind === 'outro') && newest?.kind === 'npc' };
}

/** The attempts to submit (copy). Meaningful once the phase is 'done'. */
export function resultAttempts(s: ChatState): TrustTrapAction[][] {
  return s.attempts.map((a) => [...a]);
}
