import {
  applyTrustTrapResult, arcadeProfileSchema, emptyArcadeSnapshot, trustTrapRunReportSchema, trustTrapStateSchema,
  type ArcadeSnapshot, type TrustTrapResult, type TrustTrapRunReport,
} from '@shieldarc/shared';
import type { DatabaseSync } from 'node:sqlite';
import { tx } from './db';

const GAME = 'trust-trap';
const iso = (ms: number) => new Date(ms).toISOString();

interface ProfileRow {
  shield_coins: number; literacy_score: number; current_streak: number; last_played_date: string | null;
  last_game_id: string | null; unlocked_vehicles: string; equipped_vehicle: string; badges: string; updated_at: string;
}

/** No rows → an empty snapshot (GET never writes). A corrupt row → warning + empty. */
export function getArcadeSnapshot(db: DatabaseSync, now: number): ArcadeSnapshot {
  const empty = emptyArcadeSnapshot(iso(now));
  const p = db.prepare('SELECT * FROM arcade_profile WHERE id = 1').get() as ProfileRow | undefined;
  const g = db.prepare('SELECT state FROM arcade_game_state WHERE game_id = ?').get(GAME) as { state: string } | undefined;
  try {
    const profile = p
      ? arcadeProfileSchema.parse({
        shieldCoins: p.shield_coins, safetyLiteracyScore: p.literacy_score, currentStreak: p.current_streak,
        unlockedVehicles: JSON.parse(p.unlocked_vehicles), equippedVehicle: p.equipped_vehicle,
        badges: JSON.parse(p.badges), updatedAt: p.updated_at,
        ...(p.last_played_date ? { lastPlayedDateKey: p.last_played_date } : {}),
        ...(p.last_game_id ? { lastGameId: p.last_game_id } : {}),
      })
      : empty.profile;
    const trustTrap = g ? trustTrapStateSchema.parse(JSON.parse(g.state)) : empty.trustTrap;
    return { profile, trustTrap };
  } catch (e) {
    console.warn('arcade rows are corrupt, serving an empty snapshot:', e);
    return empty;
  }
}

/** Idempotent on `runId`. Throws TrustTrapLockedError for a locked chat (nothing written). */
export function recordTrustTrapResult(db: DatabaseSync, result: TrustTrapResult, now: number):
  { snapshot: ArcadeSnapshot; report: TrustTrapRunReport; duplicate: boolean } {
  return tx(db, () => {
    const dup = db.prepare('SELECT detail FROM arcade_runs WHERE run_id = ?').get(result.runId) as { detail: string } | undefined;
    if (dup) {
      const report = trustTrapRunReportSchema.parse(JSON.parse(dup.detail).report);
      return { snapshot: getArcadeSnapshot(db, now), report, duplicate: true };
    }
    const t = result.playedAt === undefined ? NaN : Date.parse(result.playedAt);
    const current = getArcadeSnapshot(db, now);
    let atMs = Number.isFinite(t) && t <= now ? t : now;
    // Never earlier than the last recorded play, so a stale or hand-crafted date can't rewind "Last played".
    const prevMs = current.trustTrap.lastPlayedAt === null ? NaN : Date.parse(current.trustTrap.lastPlayedAt);
    if (Number.isFinite(prevMs) && atMs < prevMs) atMs = prevMs;
    const at = iso(atMs);
    const { snapshot, report } = applyTrustTrapResult(current, result, at);
    const p = snapshot.profile;
    db.prepare(`INSERT INTO arcade_profile (id, shield_coins, literacy_score, current_streak, last_played_date, last_game_id,
        unlocked_vehicles, equipped_vehicle, badges, updated_at) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET shield_coins = excluded.shield_coins, literacy_score = excluded.literacy_score,
        current_streak = excluded.current_streak, last_played_date = excluded.last_played_date, last_game_id = excluded.last_game_id,
        unlocked_vehicles = excluded.unlocked_vehicles, equipped_vehicle = excluded.equipped_vehicle,
        badges = excluded.badges, updated_at = excluded.updated_at`)
      .run(p.shieldCoins, p.safetyLiteracyScore, p.currentStreak, p.lastPlayedDateKey ?? null, p.lastGameId ?? null,
        JSON.stringify(p.unlockedVehicles), p.equippedVehicle, JSON.stringify(p.badges), p.updatedAt);
    db.prepare(`INSERT INTO arcade_game_state (game_id, state, updated_at) VALUES (?, ?, ?)
      ON CONFLICT(game_id) DO UPDATE SET state = excluded.state, updated_at = excluded.updated_at`)
      .run(GAME, JSON.stringify(snapshot.trustTrap), at);
    db.prepare(`INSERT INTO arcade_runs (run_id, game_id, difficulty, score, accuracy_pct, coins_earned, detail, created_at)
      VALUES (?, ?, 'easy', ?, ?, ?, ?, ?)`)
      .run(result.runId, GAME, report.smartChoices, report.smartChoices * 25, report.coinsEarned + report.bonusCoins,
        JSON.stringify({ attempts: result.attempts, report }), at);
    return { snapshot, report, duplicate: false };
  });
}

export function clearArcade(db: DatabaseSync): void {
  for (const t of ['arcade_runs', 'arcade_profile', 'arcade_game_state']) db.exec(`DELETE FROM ${t}`);
}
