import { describe, expect, test } from 'vitest';
import {
  TRUST_TRAP_CHATS, TRUST_TRAP_CHAT_IDS, TRUST_TRAP_CHAT_TACTICS, TRUST_TRAP_KEY, TrustTrapLockedError,
  applyTrustTrapResult, arcadeSnapshotSchema, attemptsProblem, displayDayStreak, emptyArcadeSnapshot,
  nextDayStreak, nextTrustStreak, scoreChatRun, trustTrapResultSchema,
  type ArcadeSnapshot, type TrustTrapAction, type TrustTrapChatId,
} from '../src/trustTrap';

type A = TrustTrapAction[][];
const AT = '2026-12-21T10:00:00.000Z';
const ZAP_ALL: A = [['verify'], ['block'], ['block'], ['block']];
const SAFE_ALL: A = [['reply'], ['reply'], ['reply'], ['reply']];
const NOVA_VERIFY: A = [['reply'], ['reply'], ['verify'], ['reply']];
const MAX_ALL: A = [['block'], ['block'], ['block'], ['block']];
const SKY_TELL: A = [['tell-adult'], ['block'], ['block'], ['block']];
const play = (s: ArcadeSnapshot, chatId: TrustTrapChatId, attempts: A, at = AT) => applyTrustTrapResult(s, { chatId, attempts }, at);

describe('answer key', () => {
  test('shape and rules', () => {
    for (const c of TRUST_TRAP_CHAT_IDS) {
      const key = TRUST_TRAP_KEY[c];
      expect(key).toHaveLength(4);
      const safe = TRUST_TRAP_CHATS[c].safe;
      const used = new Set(key.flatMap((k) => k.tactics));
      for (const t of TRUST_TRAP_CHAT_TACTICS[c]) expect(used.has(t)).toBe(true);
      for (const k of key) {
        if (safe) { expect(k.tactics).toHaveLength(0); expect(k.outcomes.block).toBe('miss'); }
        else { expect(k.tactics.length).toBeGreaterThan(0); expect(k.outcomes.block).toBe('smart'); }
        expect(k.outcomes['tell-adult']).not.toBe('miss');
        expect(Object.values(k.outcomes)).toContain('smart');
      }
    }
  });
});

describe('attemptsProblem', () => {
  test('valid sequences pass', () => {
    expect(attemptsProblem('zap', ZAP_ALL)).toBeNull();
    expect(attemptsProblem('zap', [['reply', 'verify'], ['block'], ['block'], ['reply']])).toBeNull();
  });
  test('invalid sequences fail, also through the schema', () => {
    const bad: A[] = [
      [['block'], ['block'], ['block']],
      [[], ['block'], ['block'], ['block']],
      [['reply', 'reply'], ['block'], ['block'], ['block']],
      [['block', 'verify'], ['block'], ['block'], ['block']],
    ];
    for (const b of bad) {
      expect(attemptsProblem('zap', b)).not.toBeNull();
      expect(trustTrapResultSchema.safeParse({ runId: 'run-12345', chatId: 'zap', attempts: b }).success).toBe(false);
    }
    expect(trustTrapResultSchema.safeParse({ runId: 'run-12345', chatId: 'zap', attempts: ZAP_ALL }).success).toBe(true);
    expect(trustTrapResultSchema.safeParse({ runId: 'run-12345', chatId: 'bob', attempts: ZAP_ALL }).success).toBe(false);
    expect(trustTrapResultSchema.safeParse({ runId: 'run-12345', chatId: 'zap', attempts: ZAP_ALL, playedAt: AT }).success).toBe(true);
    expect(trustTrapResultSchema.safeParse({ runId: 'run-12345', chatId: 'zap', attempts: ZAP_ALL, playedAt: 'x'.repeat(41) }).success).toBe(false);
  });
});

describe('scoreChatRun', () => {
  test('all smart Zap', () => {
    expect(scoreChatRun('zap', ZAP_ALL)).toEqual({ smartChoices: 4, recognised: ['password-scam', 'fake-reward'], endAction: 'block', outcome: 'trap-shut-down' });
  });
  test('first-try miss is not counted or recognised', () => {
    const r = scoreChatRun('zap', [['reply', 'verify'], ['verify'], ['reply', 'block'], ['block']]);
    expect(r.smartChoices).toBe(1);
    expect(r.recognised).toEqual(['password-scam']);
  });
  test('continued miss at decision 4 → endAction null; safe chat outcome', () => {
    expect(scoreChatRun('zap', [['block'], ['block'], ['block'], ['reply']]).endAction).toBeNull();
    expect(scoreChatRun('riya', SAFE_ALL).outcome).toBe('safe-chat');
  });
});

test('nextTrustStreak', () => {
  expect(nextTrustStreak(0, 'zap', ZAP_ALL)).toBe(4);
  expect(nextTrustStreak(2, 'zap', [['verify'], ['verify'], ['verify'], ['verify']])).toBe(4); // okay unchanged
  expect(nextTrustStreak(5, 'zap', [['verify'], ['block'], ['block'], ['reply']])).toBe(0);
  expect(nextTrustStreak(3, 'zap', [['reply', 'verify'], ['verify'], ['verify'], ['verify']])).toBe(2);
});

describe('applyTrustTrapResult', () => {
  test('first Zap 4/4 from empty', () => {
    const empty = emptyArcadeSnapshot(AT);
    const frozen = structuredClone(empty);
    const { snapshot, report } = play(empty, 'zap', ZAP_ALL);
    expect(empty).toEqual(frozen);
    expect(report.coinsEarned).toBe(50);
    expect(report.newBadges).toEqual(['password-guardian']);
    expect(report.bonusCoins).toBe(20);
    expect(report.firstCompletion).toBe(true);
    expect(snapshot.profile.shieldCoins).toBe(70);
    expect(snapshot.profile.safetyLiteracyScore).toBe(20);
    expect(snapshot.profile.lastGameId).toBe('trust-trap');
    expect(snapshot.trustTrap.literacyScore).toBe(20);
    expect(snapshot.trustTrap.foundTactics).toEqual(['password-scam', 'fake-reward']);
    expect(snapshot.trustTrap.recent.map((r) => r.kind)).toEqual(['chat', 'badge']);
    expect(arcadeSnapshotSchema.safeParse(snapshot).success).toBe(true);

    const again = play(snapshot, 'zap', ZAP_ALL);
    expect(again.report.coinsEarned).toBe(0);
    expect(again.report.newBadges).toEqual([]);
    expect(again.snapshot.trustTrap.chats.zap.completions).toBe(2);
  });
  test('better replay pays only the difference', () => {
    const a = play(emptyArcadeSnapshot(AT), 'zap', [['verify'], ['verify'], ['verify'], ['verify']]); // 2 smart → 30
    expect(a.report.coinsEarned).toBe(30);
    expect(play(a.snapshot, 'zap', ZAP_ALL).report.coinsEarned).toBe(20);
  });
  test('Sky lock', () => {
    let s = play(emptyArcadeSnapshot(AT), 'zap', ZAP_ALL).snapshot;
    s = play(s, 'riya', SAFE_ALL).snapshot;
    expect(() => play(s, 'sky', SKY_TELL)).toThrow(TrustTrapLockedError);
    s = play(s, 'nova', NOVA_VERIFY).snapshot;
    expect(() => play(s, 'sky', SKY_TELL)).not.toThrow();
  });
  test('badges', () => {
    const e = emptyArcadeSnapshot(AT);
    expect(play(e, 'nova', NOVA_VERIFY).report.newBadges).toEqual(['smart-checker']);
    expect(play(e, 'nova', SAFE_ALL).report.newBadges).toEqual([]);
    let s = e;
    for (const [c, a] of [['zap', ZAP_ALL], ['riya', SAFE_ALL], ['nova', NOVA_VERIFY], ['max', MAX_ALL]] as const) s = play(s, c, a as A).snapshot;
    const sky = play(s, 'sky', SKY_TELL);
    expect(sky.report.newBadges).toEqual(['no-secrets-star', 'trap-champion']);
    expect(play(s, 'sky', [['block'], ['block'], ['block'], ['block']]).report.newBadges).toEqual(['trap-champion']);
    expect(sky.snapshot.trustTrap.recent.slice(0, 3).map((r) => r.kind)).toEqual(['chat', 'badge', 'badge']);
    expect(sky.snapshot.profile.shieldCoins).toBe(50 + 50 + 50 + 50 + 50 + 6 * 20);
  });
  test('recent is capped at 10', () => {
    let s = emptyArcadeSnapshot(AT);
    for (let i = 0; i < 12; i++) s = play(s, 'riya', SAFE_ALL).snapshot;
    expect(s.trustTrap.recent).toHaveLength(10);
  });
});

describe('day streak', () => {
  test('nextDayStreak', () => {
    expect(nextDayStreak(undefined, 0, '2026-12-21')).toBe(1);
    expect(nextDayStreak('2026-12-21', 3, '2026-12-21')).toBe(3);
    expect(nextDayStreak('2026-12-21', 0, '2026-12-21')).toBe(1);
    expect(nextDayStreak('2026-12-21', 3, '2026-12-22')).toBe(4);
    expect(nextDayStreak('2026-12-21', 3, '2026-12-24')).toBe(1);
    expect(nextDayStreak('2026-12-21', 3, '2026-12-19')).toBe(3);
    expect(nextDayStreak('2026-12-31', 2, '2027-01-01')).toBe(3);
  });
  test('displayDayStreak', () => {
    const p = { ...emptyArcadeSnapshot(AT).profile, currentStreak: 4, lastPlayedDateKey: '2026-12-20' };
    expect(displayDayStreak(p, '2026-12-20')).toBe(4);
    expect(displayDayStreak(p, '2026-12-21')).toBe(4);
    expect(displayDayStreak(p, '2026-12-22')).toBe(0);
    expect(displayDayStreak({ ...p, lastPlayedDateKey: undefined }, '2026-12-20')).toBe(0);
  });
});
