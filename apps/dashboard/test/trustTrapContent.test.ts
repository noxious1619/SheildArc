import {
  outcomeOf, TRUST_TRAP_ACTIONS, TRUST_TRAP_BADGE_IDS, TRUST_TRAP_CHAT_IDS, TRUST_TRAP_CHAT_TACTICS, TRUST_TRAP_CHATS,
  TRUST_TRAP_KEY, TRUST_TRAP_TACTIC_IDS,
} from '@shieldarc/shared';
import { expect, test } from 'vitest';
import { BADGES } from '../lib/arcade/trustTrap/badges';
import { CHAT_ORDER, CHATS } from '../lib/arcade/trustTrap/content';
import { COPY } from '../lib/arcade/trustTrap/copy';
import { STARTERS } from '../lib/arcade/trustTrap/starters';
import { TACTICS } from '../lib/arcade/trustTrap/tactics';

const words = (s: string) => s.trim().split(/\s+/).length;
const allText = (v: unknown): string[] =>
  typeof v === 'string' ? [v] : Array.isArray(v) ? v.flatMap(allText) : v && typeof v === 'object' ? Object.values(v).flatMap(allText) : [];

test('CHATS has the 5 chats in order and mirrors TRUST_TRAP_CHATS', () => {
  expect(CHAT_ORDER).toEqual(TRUST_TRAP_CHAT_IDS);
  expect(Object.keys(CHATS)).toEqual([...TRUST_TRAP_CHAT_IDS]);
  for (const id of TRUST_TRAP_CHAT_IDS) {
    const c = CHATS[id];
    expect(c.id).toBe(id);
    expect({ name: c.name, app: c.app, safe: c.safe }).toEqual(TRUST_TRAP_CHATS[id]);
  }
});

test('each chat: 4 beats, npc last line, 4 complete options, highlights inside the last npc line', () => {
  for (const id of TRUST_TRAP_CHAT_IDS) {
    const c = CHATS[id];
    expect(c.beats).toHaveLength(4);
    c.beats.forEach((b, i) => {
      expect(b.lines.length).toBeGreaterThanOrEqual(1);
      const last = b.lines[b.lines.length - 1]!;
      expect(last.from, `${id} beat ${i}`).toBe('npc');
      for (const a of TRUST_TRAP_ACTIONS) {
        const o = b.decision.options[a];
        expect(o.feedback.length, `${id} ${i} ${a}`).toBeGreaterThan(0);
        expect(words(o.feedback), `${id} ${i} ${a} feedback`).toBeLessThanOrEqual(25);
        if (a === 'reply' || a === 'verify') expect(o.reply?.length, `${id} ${i} ${a} reply`).toBeGreaterThan(0);
      }
      expect(words(b.decision.hint), `${id} ${i} hint`).toBeLessThanOrEqual(16);
      if (!c.safe) expect(b.decision.highlight, `${id} ${i}`).toBeDefined();
      if (b.decision.highlight) expect(last.text).toContain(b.decision.highlight);
      if (b.decision.missTitle) expect(c.safe).toBe(true);
    });
  }
});

test('no content contains a URL scheme', () => {
  const text = allText([CHATS, TACTICS, BADGES, STARTERS, COPY]);
  for (const t of text) expect(t.toLowerCase()).not.toContain('http');
});

test('the preview is the start of one of the chat\'s npc lines', () => {
  // Sky's preview ("can you keep a secret?") is from beat 2, so this checks any beat, not only beat 1.
  for (const id of TRUST_TRAP_CHAT_IDS) {
    const c = CHATS[id];
    const npcLines = c.beats.flatMap((b) => b.lines).filter((l) => l.from === 'npc').map((l) => l.text);
    expect(npcLines.some((t) => t.startsWith(c.preview)), id).toBe(true);
  }
  expect(CHATS.zap.beats[0].lines.some((l) => l.text.startsWith(CHATS.zap.preview))).toBe(true);
});

test('TACTICS: 9 in key order, highlight in quote, chat matches, every "do" action is smart somewhere for that tactic', () => {
  expect(TACTICS.map((t) => t.id)).toEqual([...TRUST_TRAP_TACTIC_IDS]);
  for (const t of TACTICS) {
    expect(t.quote).toContain(t.highlight);
    expect(TRUST_TRAP_CHAT_TACTICS[t.chatId]).toContain(t.id);
    for (const a of t.do) {
      const ok = TRUST_TRAP_KEY[t.chatId].some((d, i) => d.tactics.includes(t.id) && outcomeOf(t.chatId, i, a) === 'smart');
      expect(ok, `${t.id} ${a}`).toBe(true);
    }
  }
});

test('BADGES has 6 in id order; STARTERS has 6', () => {
  expect(BADGES.map((b) => b.id)).toEqual([...TRUST_TRAP_BADGE_IDS]);
  expect(STARTERS).toHaveLength(6);
});
