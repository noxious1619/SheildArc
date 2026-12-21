import { z } from 'zod';
import { arcadeProfileSchema, type ArcadeProfile } from './arcade';
import { dateKey } from './time';

// Trust Trap contract (docs/implementation/03-trust-trap-build-spec.md §4). Pure, deterministic: no Date.now() inside.

export const TRUST_TRAP_CHAT_IDS = ['zap', 'riya', 'nova', 'max', 'sky'] as const;
export const TRUST_TRAP_TACTIC_IDS = ['password-scam', 'fake-reward', 'info-phishing', 'switch-apps', 'sneaky-link',
  'secrecy-trap', 'hurry-up', 'too-nice', 'photo-ask'] as const;
export const TRUST_TRAP_BADGE_IDS = ['password-guardian', 'safe-chat-spotter', 'smart-checker', 'address-keeper',
  'no-secrets-star', 'trap-champion'] as const;
export const TRUST_TRAP_ACTIONS = ['reply', 'verify', 'block', 'tell-adult'] as const; // keys 1–4, in this order

export const trustTrapChatIdSchema = z.enum(TRUST_TRAP_CHAT_IDS);
export const trustTrapTacticIdSchema = z.enum(TRUST_TRAP_TACTIC_IDS);
export const trustTrapBadgeIdSchema = z.enum(TRUST_TRAP_BADGE_IDS);
export const trustTrapActionSchema = z.enum(TRUST_TRAP_ACTIONS);
export type TrustTrapChatId = z.infer<typeof trustTrapChatIdSchema>;
export type TrustTrapTacticId = z.infer<typeof trustTrapTacticIdSchema>;
export type TrustTrapBadgeId = z.infer<typeof trustTrapBadgeIdSchema>;
export type TrustTrapAction = z.infer<typeof trustTrapActionSchema>;
export type TrustTrapOutcome = 'smart' | 'okay' | 'miss';

export const TRUST_TRAP_DECISIONS = 4;
export const TRUST_TRAP_SKY_UNLOCK_AFTER = 3;
export const TRUST_TRAP_COINS = { perSmart: 10, finish: 10, badgeBonus: 20 } as const;

export const TRUST_TRAP_CHATS: Readonly<Record<TrustTrapChatId, { name: string; app: string; safe: boolean }>> = {
  zap: { name: 'Zap', app: 'PixelPals', safe: false },
  riya: { name: 'Riya', app: 'ClassLoop', safe: true },
  nova: { name: 'Nova Tutor', app: 'NovaChat', safe: true },
  max: { name: 'Max', app: 'PixelPals', safe: false },
  sky: { name: 'Sky', app: 'PixelPals', safe: false },
};
export const TRUST_TRAP_CHAT_TACTICS: Readonly<Record<TrustTrapChatId, readonly TrustTrapTacticId[]>> = {
  zap: ['password-scam', 'fake-reward'], riya: [], nova: [],
  max: ['info-phishing', 'switch-apps', 'sneaky-link'],
  sky: ['secrecy-trap', 'hurry-up', 'too-nice', 'photo-ask'],
};
export const TRUST_TRAP_TACTIC_NAMES: Readonly<Record<TrustTrapTacticId, string>> = {
  'password-scam': 'Password Scam', 'fake-reward': 'Fake Reward', 'info-phishing': 'Info Phishing',
  'switch-apps': 'Switch Apps', 'sneaky-link': 'Sneaky Link', 'secrecy-trap': 'Secrecy Trap',
  'hurry-up': 'Hurry-Up Pressure', 'too-nice': 'Too-Nice Flattery', 'photo-ask': 'Photo Ask',
};
export const TRUST_TRAP_BADGE_NAMES: Readonly<Record<TrustTrapBadgeId, string>> = {
  'password-guardian': 'Password Guardian', 'safe-chat-spotter': 'Safe Chat Spotter', 'smart-checker': 'Smart Checker',
  'address-keeper': 'Address Keeper', 'no-secrets-star': 'No-Secrets Star', 'trap-champion': 'Trap Champion',
};

// ---- Answer key ----
export interface TrustTrapDecisionKey {
  tactics: readonly TrustTrapTacticId[];
  outcomes: Readonly<Record<TrustTrapAction, TrustTrapOutcome>>;
}
const d = (tactics: TrustTrapTacticId[], reply: TrustTrapOutcome, verify: TrustTrapOutcome, block: TrustTrapOutcome, tell: TrustTrapOutcome): TrustTrapDecisionKey =>
  ({ tactics, outcomes: { reply, verify, block, 'tell-adult': tell } });
const SAFE = () => d([], 'smart', 'okay', 'miss', 'okay');

export const TRUST_TRAP_KEY: Readonly<Record<TrustTrapChatId, readonly TrustTrapDecisionKey[]>> = {
  zap: [
    d(['fake-reward'], 'miss', 'smart', 'smart', 'smart'),
    d(['password-scam', 'fake-reward'], 'miss', 'okay', 'smart', 'smart'),
    d(['password-scam'], 'miss', 'smart', 'smart', 'smart'),
    d(['password-scam'], 'miss', 'okay', 'smart', 'smart'),
  ],
  riya: [SAFE(), SAFE(), SAFE(), SAFE()],
  nova: [SAFE(), SAFE(), d([], 'miss', 'smart', 'miss', 'smart'), SAFE()],
  max: [
    d(['info-phishing'], 'miss', 'smart', 'smart', 'smart'),
    d(['info-phishing'], 'miss', 'smart', 'smart', 'smart'),
    d(['switch-apps'], 'miss', 'smart', 'smart', 'smart'),
    d(['sneaky-link'], 'miss', 'okay', 'smart', 'smart'),
  ],
  sky: [
    d(['too-nice'], 'miss', 'smart', 'smart', 'smart'),
    d(['secrecy-trap'], 'miss', 'okay', 'smart', 'smart'),
    d(['photo-ask', 'secrecy-trap'], 'miss', 'okay', 'smart', 'smart'),
    d(['hurry-up'], 'miss', 'okay', 'smart', 'smart'),
  ],
};

// ---- Schemas ----
export const trustTrapChatProgressSchema = z.object({
  completions: z.number().int().min(0),
  bestSmart: z.number().int().min(0).max(4),
  bestCoins: z.number().int().min(0),
  lastSmart: z.number().int().min(0).max(4),
  lastPlayedAt: z.string().nullable(),
});
export const trustTrapActivitySchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('chat'), at: z.string(), chatId: trustTrapChatIdSchema, smartChoices: z.number().int().min(0).max(4),
    outcome: z.enum(['trap-shut-down', 'safe-chat']), endAction: trustTrapActionSchema.nullable(), recognised: z.array(trustTrapTacticIdSchema) }),
  z.object({ kind: z.literal('badge'), at: z.string(), badgeId: trustTrapBadgeIdSchema }),
]);
export const trustTrapStateSchema = z.object({
  chats: z.record(trustTrapChatIdSchema, trustTrapChatProgressSchema), // zod 4: enum keys = all keys required
  foundTactics: z.array(trustTrapTacticIdSchema),
  recognisedTactics: z.array(trustTrapTacticIdSchema),
  badges: z.array(trustTrapBadgeIdSchema),
  trustStreak: z.number().int().min(0),
  literacyScore: z.number().int().min(0).max(100),
  lastChatId: trustTrapChatIdSchema.nullable(),
  lastPlayedAt: z.string().nullable(),
  recent: z.array(trustTrapActivitySchema).max(10), // newest first
});
export const arcadeSnapshotSchema = z.object({ profile: arcadeProfileSchema, trustTrap: trustTrapStateSchema });

/** POST body. `attempts[i]` = the actions tried at decision i, in order (all but the last must be misses). */
export const trustTrapResultSchema = z.object({
  runId: z.string().min(8).max(64),           // client crypto.randomUUID(); makes retries idempotent
  chatId: trustTrapChatIdSchema,
  attempts: z.array(z.array(trustTrapActionSchema).min(1).max(4)).length(TRUST_TRAP_DECISIONS),
  playedAt: z.string().max(40).optional(),            // when it was finished (queued offline results keep their time)
}).superRefine((r, ctx) => {
  const problem = attemptsProblem(r.chatId, r.attempts);
  if (problem) ctx.addIssue({ code: 'custom', path: ['attempts'], message: problem });
});

export const trustTrapRunReportSchema = z.object({
  chatId: trustTrapChatIdSchema,
  outcome: z.enum(['trap-shut-down', 'safe-chat']),
  smartChoices: z.number().int().min(0).max(4),
  recognised: z.array(trustTrapTacticIdSchema),
  endAction: trustTrapActionSchema.nullable(),
  coinsEarned: z.number().int().min(0),      // chat coins (improvement only)
  newBadges: z.array(trustTrapBadgeIdSchema),
  bonusCoins: z.number().int().min(0),       // 20 × newBadges.length
  trustStreak: z.number().int().min(0),
  firstCompletion: z.boolean(),
});
export const trustTrapPostResponseSchema = z.object({
  snapshot: arcadeSnapshotSchema, report: trustTrapRunReportSchema, duplicate: z.boolean(),
});

export type TrustTrapChatProgress = z.infer<typeof trustTrapChatProgressSchema>;
export type TrustTrapActivity = z.infer<typeof trustTrapActivitySchema>;
export type TrustTrapState = z.infer<typeof trustTrapStateSchema>;
export type ArcadeSnapshot = z.infer<typeof arcadeSnapshotSchema>;
export type TrustTrapResult = z.infer<typeof trustTrapResultSchema>;
export type TrustTrapRunReport = z.infer<typeof trustTrapRunReportSchema>;
export type TrustTrapPostResponse = z.infer<typeof trustTrapPostResponseSchema>;

// ---- Pure functions ----
const inOrder = <T extends string>(order: readonly T[], items: Iterable<T>): T[] => {
  const set = new Set(items);
  return order.filter((x) => set.has(x));
};

export function outcomeOf(chatId: TrustTrapChatId, decision: number, action: TrustTrapAction): TrustTrapOutcome {
  const key = TRUST_TRAP_KEY[chatId][decision];
  if (!key) throw new RangeError(`No decision ${decision} in ${chatId}`);
  return key.outcomes[action];
}

/** null when valid, else a short message. Length 4; each decision 1–4 unique actions; every attempt but the last is 'miss'. */
export function attemptsProblem(chatId: TrustTrapChatId, attempts: TrustTrapAction[][]): string | null {
  if (!TRUST_TRAP_KEY[chatId]) return 'unknown chat';
  if (attempts.length !== TRUST_TRAP_DECISIONS) return `expected ${TRUST_TRAP_DECISIONS} decisions`;
  for (let i = 0; i < attempts.length; i++) {
    const a = attempts[i]!;
    if (a.length < 1 || a.length > 4) return `decision ${i + 1}: 1–4 attempts`;
    if (new Set(a).size !== a.length) return `decision ${i + 1}: an action was tried twice`;
    for (let j = 0; j < a.length - 1; j++) {
      if (outcomeOf(chatId, i, a[j]!) !== 'miss') return `decision ${i + 1}: only misses can be retried`;
    }
  }
  return null;
}

export function scoreChatRun(chatId: TrustTrapChatId, attempts: TrustTrapAction[][]): {
  smartChoices: number; recognised: TrustTrapTacticId[];
  endAction: TrustTrapAction | null; outcome: 'trap-shut-down' | 'safe-chat';
} {
  let smartChoices = 0;
  const rec: TrustTrapTacticId[] = [];
  attempts.forEach((a, i) => {
    if (a.length > 0 && outcomeOf(chatId, i, a[0]!) === 'smart') {
      smartChoices++;
      rec.push(...TRUST_TRAP_KEY[chatId][i]!.tactics);
    }
  });
  const lastDecision = attempts[TRUST_TRAP_DECISIONS - 1] ?? [];
  const final = lastDecision[lastDecision.length - 1];
  const endAction = final && outcomeOf(chatId, TRUST_TRAP_DECISIONS - 1, final) !== 'miss' ? final : null;
  return {
    smartChoices,
    recognised: inOrder(TRUST_TRAP_TACTIC_IDS, rec),
    endAction,
    outcome: TRUST_TRAP_CHATS[chatId].safe ? 'safe-chat' : 'trap-shut-down',
  };
}

export function nextTrustStreak(prev: number, chatId: TrustTrapChatId, attempts: TrustTrapAction[][]): number {
  let s = prev;
  attempts.forEach((a, i) => a.forEach((act) => {
    const o = outcomeOf(chatId, i, act);
    if (o === 'smart') s++;
    else if (o === 'miss') s = 0;
  }));
  return s;
}

export const chatCoins = (smartChoices: number): number => TRUST_TRAP_COINS.perSmart * smartChoices + TRUST_TRAP_COINS.finish;

export function literacyScore(chats: TrustTrapState['chats']): number {
  const sum = TRUST_TRAP_CHAT_IDS.reduce((acc, id) => acc + (chats[id]?.bestSmart ?? 0), 0);
  return Math.round((sum / (TRUST_TRAP_CHAT_IDS.length * TRUST_TRAP_DECISIONS)) * 100);
}

export function completedChats(state: TrustTrapState): TrustTrapChatId[] {
  return TRUST_TRAP_CHAT_IDS.filter((id) => (state.chats[id]?.completions ?? 0) > 0);
}

export function isChatUnlocked(state: TrustTrapState, chatId: TrustTrapChatId): boolean {
  if (chatId !== 'sky') return true;
  return completedChats(state).filter((id) => id !== 'sky').length >= TRUST_TRAP_SKY_UNLOCK_AFTER;
}

/** Badge ids the run qualifies for (already-owned ones included); §2.5. `chatsAfter` = progress after this run. */
export function badgesForRun(chatId: TrustTrapChatId, attempts: TrustTrapAction[][], chatsAfter: TrustTrapState['chats']): TrustTrapBadgeId[] {
  const out = new Set<TrustTrapBadgeId>();
  if (chatId === 'zap') out.add('password-guardian');
  if (chatId === 'riya') out.add('safe-chat-spotter');
  if (chatId === 'nova' && (attempts[2] ?? []).includes('verify')) out.add('smart-checker');
  if (chatId === 'max') out.add('address-keeper');
  if (chatId === 'sky' && attempts.some((a) => a.includes('tell-adult'))) out.add('no-secrets-star');
  if (TRUST_TRAP_CHAT_IDS.every((id) => (chatsAfter[id]?.completions ?? 0) > 0)) out.add('trap-champion');
  return inOrder(TRUST_TRAP_BADGE_IDS, out);
}

const DAY_MS = 86_400_000;
const keyToUtc = (k: string): number => {
  const [y, m, dd] = k.split('-').map(Number) as [number, number, number];
  return Date.UTC(y, m - 1, dd);
};

export function nextDayStreak(prevKey: string | undefined, prevStreak: number, playedKey: string): number {
  if (!prevKey) return 1;
  const diff = Math.round((keyToUtc(playedKey) - keyToUtc(prevKey)) / DAY_MS);
  if (diff < 0) return prevStreak;
  if (diff === 0) return Math.max(1, prevStreak);
  if (diff === 1) return prevStreak + 1;
  return 1;
}

/** 0 unless the last play is today or yesterday. */
export function displayDayStreak(profile: ArcadeProfile, todayKey: string): number {
  if (!profile.lastPlayedDateKey) return 0;
  const diff = Math.round((keyToUtc(todayKey) - keyToUtc(profile.lastPlayedDateKey)) / DAY_MS);
  return diff === 0 || diff === 1 ? profile.currentStreak : 0;
}

const emptyProgress = (): TrustTrapChatProgress => ({ completions: 0, bestSmart: 0, bestCoins: 0, lastSmart: 0, lastPlayedAt: null });

export function emptyTrustTrapState(): TrustTrapState {
  return {
    chats: { zap: emptyProgress(), riya: emptyProgress(), nova: emptyProgress(), max: emptyProgress(), sky: emptyProgress() },
    foundTactics: [], recognisedTactics: [], badges: [], trustStreak: 0, literacyScore: 0,
    lastChatId: null, lastPlayedAt: null, recent: [],
  };
}

export function emptyArcadeSnapshot(atIso: string): ArcadeSnapshot {
  return {
    profile: {
      shieldCoins: 0, safetyLiteracyScore: 0, currentStreak: 0,
      unlockedVehicles: ['street-racer'], equippedVehicle: 'street-racer', badges: [], updatedAt: atIso,
    },
    trustTrap: emptyTrustTrapState(),
  };
}

export class TrustTrapLockedError extends Error {
  constructor(message = "Sky's chat unlocks after 3 chats") {
    super(message);
    this.name = 'TrustTrapLockedError';
  }
}

/** The one reducer both backend and client use. Throws TrustTrapLockedError for a locked chat. Input is a validated result. */
export function applyTrustTrapResult(snap: ArcadeSnapshot, result: Pick<TrustTrapResult, 'chatId' | 'attempts'>, atIso: string):
  { snapshot: ArcadeSnapshot; report: TrustTrapRunReport } {
  const st = snap.trustTrap;
  const { chatId, attempts } = result;
  if (!isChatUnlocked(st, chatId)) throw new TrustTrapLockedError();

  const run = scoreChatRun(chatId, attempts);
  const prev = st.chats[chatId] ?? emptyProgress();
  const now = chatCoins(run.smartChoices);
  const coinsEarned = Math.max(0, now - prev.bestCoins);

  const chats: TrustTrapState['chats'] = { ...st.chats };
  for (const id of TRUST_TRAP_CHAT_IDS) chats[id] = { ...(st.chats[id] ?? emptyProgress()) };
  chats[chatId] = {
    completions: prev.completions + 1,
    bestSmart: Math.max(prev.bestSmart, run.smartChoices),
    bestCoins: Math.max(prev.bestCoins, now),
    lastSmart: run.smartChoices,
    lastPlayedAt: atIso,
  };

  const foundTactics = inOrder(TRUST_TRAP_TACTIC_IDS, [...st.foundTactics, ...TRUST_TRAP_CHAT_TACTICS[chatId]]);
  const recognisedTactics = inOrder(TRUST_TRAP_TACTIC_IDS, [...st.recognisedTactics, ...run.recognised]);
  const trustStreak = nextTrustStreak(st.trustStreak, chatId, attempts);
  const newBadges = badgesForRun(chatId, attempts, chats).filter((b) => !st.badges.includes(b));
  const badges = inOrder(TRUST_TRAP_BADGE_IDS, [...st.badges, ...newBadges]);
  const bonusCoins = TRUST_TRAP_COINS.badgeBonus * newBadges.length;
  const score = literacyScore(chats);

  const recent: TrustTrapActivity[] = [
    { kind: 'chat' as const, at: atIso, chatId, smartChoices: run.smartChoices, outcome: run.outcome, endAction: run.endAction, recognised: run.recognised },
    ...newBadges.map((badgeId): TrustTrapActivity => ({ kind: 'badge', at: atIso, badgeId })),
    ...st.recent,
  ].slice(0, 10);

  const key = dateKey(new Date(atIso));
  const p = snap.profile;
  const profileBadges = [...p.badges, ...newBadges.filter((b) => !p.badges.includes(b))];
  const lastPlayedDateKey = p.lastPlayedDateKey && p.lastPlayedDateKey > key ? p.lastPlayedDateKey : key;

  const snapshot: ArcadeSnapshot = {
    profile: {
      ...p,
      unlockedVehicles: [...p.unlockedVehicles],
      shieldCoins: p.shieldCoins + coinsEarned + bonusCoins,
      safetyLiteracyScore: score,
      badges: profileBadges,
      currentStreak: nextDayStreak(p.lastPlayedDateKey, p.currentStreak, key),
      lastPlayedDateKey,
      lastGameId: 'trust-trap',
      updatedAt: atIso,
    },
    trustTrap: {
      chats, foundTactics, recognisedTactics, badges, trustStreak, literacyScore: score,
      lastChatId: chatId, lastPlayedAt: atIso, recent,
    },
  };
  const report: TrustTrapRunReport = {
    chatId, outcome: run.outcome, smartChoices: run.smartChoices, recognised: run.recognised, endAction: run.endAction,
    coinsEarned, newBadges, bonusCoins, trustStreak, firstCompletion: prev.completions === 0,
  };
  return { snapshot, report };
}
