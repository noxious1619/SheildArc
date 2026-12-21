import type { TrustTrapAction } from '@shieldarc/shared';
import { expect, test } from 'vitest';
import { CHATS } from '../lib/arcade/trustTrap/content';
import {
  chatReducer, decisionsResolved, latestNpcLine, resultAttempts, stageLook, startChat, triedActions,
  type ChatEvent, type ChatState,
} from '../lib/arcade/trustTrap/engine';

const zap = CHATS.zap, riya = CHATS.riya, nova = CHATS.nova;
const run = (content: typeof zap, s: ChatState, ...events: ChatEvent[]) => events.reduce(chatReducer(content), s);
const adv: ChatEvent = { type: 'advance' };
const choose = (action: TrustTrapAction): ChatEvent => ({ type: 'choose', action });
/** Reveal every remaining line of the current beat. */
const toDecide = (content: typeof zap, s: ChatState) => {
  while (s.phase.kind === 'lines') s = run(content, s, adv);
  return s;
};

test('start shows line 0 only; advance reveals lines, then the decision opens', () => {
  let s = startChat(zap, 2);
  expect(s.transcript).toEqual([{ id: 'b0-0', kind: 'npc', text: zap.beats[0].lines[0]!.text }]);
  expect(s.phase.kind).toBe('lines');
  expect(s.streak).toBe(2);
  s = run(zap, s, adv);
  expect(s.transcript[1]).toMatchObject({ kind: 'me', text: 'haha thanks!' });
  expect(s.phase.kind).toBe('lines');
  s = run(zap, s, adv);
  expect(s.phase.kind).toBe('decide');
  expect(s.shown).toBe(3);
});

test('smart → me bubble, streak +1, feedback; okay → streak unchanged', () => {
  let s = toDecide(zap, startChat(zap, 0));
  s = run(zap, s, choose('verify'));
  expect(s.phase).toEqual({ kind: 'feedback', action: 'verify', outcome: 'smart' });
  expect(s.transcript.at(-1)).toMatchObject({ kind: 'me', text: zap.beats[0].decision.options.verify.reply });
  expect(s.streak).toBe(1);
  expect(decisionsResolved(s)).toBe(1);
  s = toDecide(zap, run(zap, s, adv));
  expect(s.beat).toBe(1);
  s = run(zap, s, choose('verify')); // okay at Zap decision 2
  expect(s.phase).toMatchObject({ kind: 'feedback', outcome: 'okay' });
  expect(s.streak).toBe(1);
});

test('miss → draft, streak 0, spotted (trap for Zap, gentle for Riya)', () => {
  let s = toDecide(zap, startChat(zap, 3));
  s = run(zap, s, choose('reply'));
  expect(s.phase).toEqual({ kind: 'spotted', action: 'reply', variant: 'trap' });
  expect(s.transcript.at(-1)).toMatchObject({ kind: 'draft' });
  expect(s.streak).toBe(0);
  let r = toDecide(riya, startChat(riya, 0));
  r = run(riya, r, choose('block'));
  expect(r.phase).toEqual({ kind: 'spotted', action: 'block', variant: 'gentle' });
});

test('tryAgain removes the draft and blocks the tried action; continue adds the line and moves on', () => {
  let s = toDecide(zap, startChat(zap, 0));
  s = run(zap, s, choose('reply'), { type: 'tryAgain' });
  expect(s.phase.kind).toBe('decide');
  expect(s.transcript.some((i) => i.kind === 'draft')).toBe(false);
  expect(triedActions(s)).toEqual(['reply']);
  expect(run(zap, s, choose('reply'))).toBe(s);
  s = run(zap, s, choose('block'));
  expect(s.attempts[0]).toEqual(['reply', 'block']);

  let r = toDecide(riya, startChat(riya, 0));
  r = run(riya, r, choose('block'), { type: 'continue' });
  expect(r.beat).toBe(1);
  expect(r.transcript.some((i) => i.kind === 'draft')).toBe(false);
  expect(r.transcript).toContainEqual(expect.objectContaining({ kind: 'arc', text: "Riya is safe. Let's keep chatting!" }));
  let z = toDecide(zap, startChat(zap, 0));
  z = run(zap, z, choose('reply'), { type: 'continue' });
  expect(z.transcript).toContainEqual(expect.objectContaining({ kind: 'arc', text: "Arc paused that one. Let's keep going!" }));
});

test('trap block before the last beat adds the practice line; at the last beat it does not', () => {
  let s = toDecide(zap, startChat(zap, 0));
  s = run(zap, s, choose('block'));
  expect(s.transcript.slice(-2)).toEqual([
    expect.objectContaining({ kind: 'pill', text: 'You blocked & reported Zap' }),
    expect.objectContaining({ kind: 'arc', text: "In real life, the chat ends here. Let's peek at Zap's next trick, just for practice." }),
  ]);
  for (let b = 1; b < 4; b++) s = run(zap, toDecide(zap, run(zap, s, adv)), choose('block'));
  expect(s.transcript.at(-1)).toMatchObject({ kind: 'pill' });
  expect(s.transcript.filter((i) => i.kind === 'arc')).toHaveLength(3);
});

test('a full Zap run ends done and resultAttempts equals the picks', () => {
  const picks: TrustTrapAction[][] = [['verify'], ['reply', 'block'], ['tell-adult'], ['block']];
  let s = startChat(zap, 0);
  for (const p of picks) {
    s = toDecide(zap, s);
    for (const a of p) {
      s = run(zap, s, choose(a));
      if (s.phase.kind === 'spotted') s = run(zap, s, { type: 'tryAgain' });
    }
    s = run(zap, s, adv);
  }
  expect(s.phase.kind).toBe('done');
  expect(resultAttempts(s)).toEqual(picks);
  expect(decisionsResolved(s)).toBe(4);
  expect(stageLook(s, zap)).toEqual({ expression: 'surprised', talking: false });
});

test('the Riya/Nova outro plays before done', () => {
  let s = startChat(nova, 0);
  for (let b = 0; b < 4; b++) {
    s = toDecide(nova, s);
    s = run(nova, s, choose(b === 2 ? 'verify' : 'reply'), adv);
  }
  expect(s.phase.kind).toBe('outro');
  expect(s.transcript.at(-1)).toMatchObject({ kind: 'npc', text: nova.outro[0]!.text });
  expect(latestNpcLine(s, nova)?.text).toBe(nova.outro[0]!.text);
  s = run(nova, s, adv);
  expect(s.phase.kind).toBe('done');
});

test('inapplicable events return the same object; the hint toggles only while deciding', () => {
  const s = startChat(zap, 0);
  for (const e of [choose('block'), { type: 'tryAgain' }, { type: 'continue' }, { type: 'toggleHint' }] as ChatEvent[]) {
    expect(run(zap, s, e)).toBe(s);
  }
  let d = toDecide(zap, s);
  expect(run(zap, d, adv)).toBe(d);
  d = run(zap, d, { type: 'toggleHint' });
  expect(d.hintOpen).toBe(true);
  expect(run(zap, d, choose('verify')).hintOpen).toBe(false);
  const done = { ...d, phase: { kind: 'done' as const } };
  expect(run(zap, done, adv)).toBe(done);
});

test('stageLook cases', () => {
  let s = startChat(zap, 0);
  expect(stageLook(s, zap)).toEqual({ expression: 'happy', talking: true });
  s = run(zap, s, adv); // a "me" line is newest
  expect(stageLook(s, zap)).toEqual({ expression: 'happy', talking: false });
  s = run(zap, s, adv);
  expect(stageLook(s, zap).expression).toBe('talking');
  expect(stageLook(run(zap, s, choose('reply')), zap).expression).toBe('sly');
  expect(stageLook(run(zap, s, choose('block')), zap).expression).toBe('surprised');
  expect(stageLook(run(zap, s, choose('verify')), zap).expression).toBe('worried');
  const r = toDecide(riya, startChat(riya, 0));
  expect(stageLook(run(riya, r, choose('block')), riya).expression).toBe('worried');
  expect(stageLook(run(riya, r, choose('reply')), riya).expression).toBe('happy');
});
