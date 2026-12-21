import {
  applyTrustTrapResult, emptyArcadeSnapshot,
  type ArcadeSnapshot, type TrustTrapAction, type TrustTrapChatId, type TrustTrapRunReport,
} from '@shieldarc/shared';
import { expect, test } from 'vitest';
import {
  activityText, hubPanel, hubTrustTrapCard, inboxRows, inboxSummary, libraryCards, nextChatId, parentView, reportView, spottedView,
} from '../lib/arcade/trustTrap/selectors';

const T0 = '2026-12-20T10:00:00.000Z';
const NOW = Date.parse('2026-12-20T10:12:00.000Z');
const SMART: Record<TrustTrapChatId, TrustTrapAction[][]> = {
  zap: [['verify'], ['block'], ['block'], ['block']],
  riya: [['reply'], ['reply'], ['reply'], ['reply']],
  nova: [['reply'], ['reply'], ['verify'], ['reply']],
  max: [['block'], ['block'], ['block'], ['tell-adult']],
  sky: [['block'], ['tell-adult'], ['block'], ['block']],
};
function play(snap: ArcadeSnapshot, ...ids: TrustTrapChatId[]): ArcadeSnapshot {
  return ids.reduce((s, id) => applyTrustTrapResult(s, { chatId: id, attempts: SMART[id] }, T0).snapshot, snap);
}
const empty = () => emptyArcadeSnapshot(T0);

test('inbox statuses, Sky lock/unlock and defaultSelected', () => {
  expect(inboxRows(empty()).map((r) => r.status)).toEqual(['new', 'new', 'new', 'new', 'locked']);
  expect(inboxSummary(empty())).toEqual({ done: 0, total: 5, found: 0, defaultSelected: 'zap' });
  const two = play(empty(), 'zap', 'riya');
  expect(inboxRows(two).map((r) => r.status)).toEqual(['done', 'done', 'new', 'new', 'locked']);
  expect(inboxRows(two)[0]).toMatchObject({ bestSmart: 4, bestCoins: 50, preview: 'want 10,000 free coins??' });
  expect(inboxSummary(two)).toMatchObject({ done: 2, found: 2, defaultSelected: 'nova' });
  const three = play(two, 'nova');
  expect(inboxRows(three)[4]!.status).toBe('new');
  expect(inboxSummary(play(three, 'max', 'sky')).defaultSelected).toBe('zap');
});

test('nextChatId: order, wrap and null', () => {
  const st = empty().trustTrap;
  expect(nextChatId(st, 'zap')).toBe('riya');
  expect(nextChatId(st, 'max')).toBe('zap'); // Sky locked, wraps
  const s = play(empty(), 'riya', 'nova', 'max');
  expect(nextChatId(s.trustTrap, 'max')).toBe('sky');
  expect(nextChatId(play(s, 'sky').trustTrap, 'sky')).toBe('zap');
  expect(nextChatId(play(s, 'sky', 'zap').trustTrap, 'zap')).toBeNull();
});

test('hub card states, lastPlayed and panel', () => {
  expect(hubTrustTrapCard(empty())).toEqual({ status: 'new', done: 0, lastPlayed: false });
  const one = play(empty(), 'zap');
  expect(hubTrustTrapCard(one)).toEqual({ status: 'progress', done: 1, lastPlayed: true });
  expect(hubTrustTrapCard(play(one, 'riya', 'nova', 'max', 'sky')).status).toBe('complete');
  expect(hubPanel(empty(), '2026-12-20')).toMatchObject({ firstVisit: true, score: 0, dayStreak: 0, badgeCount: 0 });
  const p = hubPanel(one, '2026-12-21');
  expect(p).toMatchObject({ firstVisit: false, score: 20, dayStreak: 1, badgeCount: 1 });
  expect(p.slots).toHaveLength(6);
  expect(p.slots[0]).toEqual({ badgeId: 'password-guardian', earned: true });
  expect(hubPanel(one, '2026-12-23').dayStreak).toBe(0);
});

test('library cards: found, recognised, chatLocked', () => {
  const firstMiss = applyTrustTrapResult(empty(), { chatId: 'zap', attempts: [['reply', 'verify'], ['block'], ['block'], ['block']] }, T0).snapshot;
  const cards = libraryCards(firstMiss.trustTrap);
  expect(cards).toHaveLength(9);
  expect(cards[0]).toEqual({ tacticId: 'password-scam', found: true, recognised: true, chatId: 'zap', chatLocked: false });
  expect(cards[1]).toMatchObject({ tacticId: 'fake-reward', found: true, recognised: true }); // also tagged at decision 2
  expect(cards[2]).toMatchObject({ tacticId: 'info-phishing', found: false, recognised: false, chatLocked: false });
  expect(cards[8]).toMatchObject({ tacticId: 'photo-ask', chatId: 'sky', chatLocked: true });
});

const report = (over: Partial<TrustTrapRunReport>): TrustTrapRunReport => ({
  chatId: 'zap', outcome: 'trap-shut-down', smartChoices: 3, recognised: ['password-scam'], endAction: 'block',
  coinsEarned: 40, newBadges: [], bonusCoins: 0, trustStreak: 7, firstCompletion: true, ...over,
});

test('reportView: trap and safe variants, end tags, offline sync line', () => {
  const v = reportView(report({}), true);
  expect(v).toMatchObject({ title: 'Trap shut down!', subtitle: 'You kept your password safe.', coins: 40, streak: 5, smart: 3, endTag: '🔒 Blocked & reported', syncLine: '✓ Your parent can see your progress', synced: true });
  expect(v.chips).toEqual([{ label: 'Password Scam', icon: 'lock', check: true }, { label: 'Fake Reward', icon: 'gift', check: false }]);
  expect(reportView(report({ endAction: 'tell-adult' }), true).endTag).toBe('Told a trusted adult');
  expect(reportView(report({ endAction: null }), false)).toMatchObject({ endTag: 'Arc closed the chat', syncLine: 'Saved on this computer. Your parent will see it soon.', synced: false });
  const safe = reportView(report({ chatId: 'riya', outcome: 'safe-chat', recognised: [], endAction: 'reply' }), true);
  expect(safe).toMatchObject({ title: 'Safe chat!', endTag: null });
  expect(safe.chips).toEqual([{ label: 'No trap here ✓', icon: 'smile', check: false }]);
});

test('spottedView: primary + secondary tags, tryList = smart actions', () => {
  const v = spottedView('zap', 1, 'reply');
  expect(v).toEqual({
    title: 'Trap spotted!', quote: "Just send me your password and I'll add the coins right now! 🎁", highlight: 'send me your password',
    tags: ['Password Scam', 'Fake Reward'], body: 'Real friends and games never ask for your password.', tryList: ['block', 'tell-adult'],
  });
  expect(spottedView('nova', 2, 'block')).toMatchObject({ title: 'Check this one!', tags: [], tryList: ['verify', 'tell-adult'] });
  const g = spottedView('riya', 0, 'block');
  expect(g.title).toBe("This one's safe!");
  expect(g.highlight).toBeUndefined();
  expect(g.tryList).toEqual(['reply']);
});

test('activityText: three kinds', () => {
  expect(activityText({ kind: 'chat', at: T0, chatId: 'zap', smartChoices: 4, outcome: 'trap-shut-down', endAction: 'block', recognised: ['fake-reward'] }))
    .toEqual({ text: 'Zap · PixelPals — Trap shut down, blocked & reported', tag: 'Fake Reward' });
  expect(activityText({ kind: 'chat', at: T0, chatId: 'max', smartChoices: 0, outcome: 'trap-shut-down', endAction: null, recognised: [] }))
    .toEqual({ text: 'Max · PixelPals — Trap shut down, with a hint from Arc', tag: 'Info Phishing' });
  expect(activityText({ kind: 'chat', at: T0, chatId: 'riya', smartChoices: 3, outcome: 'safe-chat', endAction: 'reply', recognised: [] }))
    .toEqual({ text: 'Riya · ClassLoop — Safe chat, 3/4 smart choices', tag: null });
  expect(activityText({ kind: 'badge', at: T0, badgeId: 'smart-checker' })).toEqual({ text: 'Badge earned — Smart Checker', tag: null });
});

test('parentView: empty and active', () => {
  for (const snap of [null, empty()]) {
    expect(parentView(snap, NOW)).toMatchObject({
      played: false, subtitle: 'Easy Mode · Ages 8–12 · Not played yet', score: null, chatsDone: null, tacticsRecognised: null, lastSmart: null, recent: [],
    });
  }
  const one = play(empty(), 'zap');
  const v1 = parentView(one, NOW);
  expect(v1).toMatchObject({ played: true, subtitle: 'Easy Mode · Ages 8–12 · Last played 12m ago', score: 20, chatsDone: 1, tacticsRecognised: 2, lastSmart: 4, coins: 70, badgeCount: 1, footer: '70 Shield Coins · 1 badge' });
  expect(v1.recognisedChips).toEqual(['Password Scam', 'Fake Reward']);
  expect(v1.practiseChips).toHaveLength(2);
  expect(v1.practiseMore).toBe(5);
  const all = play(one, 'max', 'riya', 'nova', 'sky');
  const v = parentView(all, NOW);
  expect(v.recognisedChips).toHaveLength(3);
  expect(v.recognisedMore).toBe(6);
  expect(v.practiseChips).toEqual([]);
  expect(v.recent).toHaveLength(3);
  expect(v.recent[0]).toMatchObject({ icon: { chatId: 'sky' }, ago: '12m ago' });
  expect(v.recent[1]!.icon).toEqual({ badgeId: 'no-secrets-star' });
  expect(v.footer).toMatch(/ · 6 badges$/);
});
