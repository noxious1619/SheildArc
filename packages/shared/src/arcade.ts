import { z } from 'zod';
import { dateKeySchema } from './domains';

// Contract from docs/implementation/02-arcade-implementation-plan.md (decision 08). Easy Mode only for now.
export const arcadeDifficultySchema = z.enum(['easy', 'hard']);
export const arcadeGameIdSchema = z.enum(['turbo-shield', 'photo-clue', 'trust-trap']);
export const arcadeProfileSchema = z.object({
  shieldCoins: z.number().int().min(0),
  safetyLiteracyScore: z.number().min(0).max(100),
  currentStreak: z.number().int().min(0),
  unlockedVehicles: z.array(z.string()),
  equippedVehicle: z.string(),
  badges: z.array(z.string()),
  updatedAt: z.string(),
  lastPlayedDateKey: dateKeySchema.optional(),
  lastGameId: arcadeGameIdSchema.optional(),
});
export const gameResultPayloadSchema = z.object({
  gameId: arcadeGameIdSchema,
  difficulty: arcadeDifficultySchema,
  score: z.number().int().min(0),
  accuracyPct: z.number().min(0).max(100),
  bestStreak: z.number().int().min(0),
  coinsEarned: z.number().int().min(0),
  tacticsOrTraps: z.array(z.string()),
});

export type ArcadeDifficulty = z.infer<typeof arcadeDifficultySchema>;
export type ArcadeGameId = z.infer<typeof arcadeGameIdSchema>;
export type ArcadeProfile = z.infer<typeof arcadeProfileSchema>;
export type GameResultPayload = z.infer<typeof gameResultPayloadSchema>;
