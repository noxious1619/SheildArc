import { randomBytes } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { addAlert } from './alertsStore';
import { tx } from './db';
import { hashPin, verifyPin } from './pin';

export const MAX_ATTEMPTS = 3;
export const LOCK_MS = 60_000;
export const TOKEN_TTL_MS = 15 * 60_000;

export type PinResult =
  | { ok: true; token: string; expiresAt: string }
  | { ok: false; attemptsLeft: number }
  | { ok: false; lockedUntil: string };

/** token → expiry (ms). In memory only: a backend restart signs the parent out. */
const tokens = new Map<string, number>();

/** Sets the parent PIN (exactly 4 digits) and lifts any lock. */
export function setPin(db: DatabaseSync, pin: string): void {
  const { hash, salt } = hashPin(pin);
  db.prepare(`INSERT INTO pin (id, hash, salt, failed, locked_until) VALUES (1, ?, ?, 0, NULL)
    ON CONFLICT(id) DO UPDATE SET hash = excluded.hash, salt = excluded.salt, failed = 0, locked_until = NULL`)
    .run(hash, salt);
}

/**
 * Three wrong PINs lock the gate for 60 s; while locked, the PIN isn't checked at all.
 * The failure count and its alert are written together. The entered digits are never stored.
 */
export function checkPin(db: DatabaseSync, pin: string, now: number = Date.now()): PinResult {
  const result = tx(db, (): { ok: true } | Exclude<PinResult, { ok: true }> => {
    const row = db.prepare('SELECT hash, salt, failed, locked_until FROM pin WHERE id = 1').get() as
      { hash: string; salt: string; failed: number; locked_until: string | null } | undefined;
    if (!row) throw new Error('no PIN set: run seed() first');
    if (row.locked_until && Date.parse(row.locked_until) > now) return { ok: false, lockedUntil: row.locked_until };

    const save = db.prepare('UPDATE pin SET failed = ?, locked_until = ? WHERE id = 1');
    if (verifyPin(pin, row)) {
      save.run(0, null);
      return { ok: true };
    }
    // An expired lock starts a fresh count.
    const failed = (row.locked_until ? 0 : row.failed) + 1;
    const lockedUntil = failed >= MAX_ATTEMPTS ? new Date(now + LOCK_MS).toISOString() : null;
    save.run(failed, lockedUntil);
    addAlert(db, { severity: 'high', source: 'pin', title: 'Failed PIN attempt', detail: 'An incorrect parent PIN was entered.' });
    return lockedUntil ? { ok: false, lockedUntil } : { ok: false, attemptsLeft: MAX_ATTEMPTS - failed };
  });
  if (!result.ok) return result;

  const token = randomBytes(32).toString('hex');
  tokens.set(token, now + TOKEN_TTL_MS);
  return { ok: true, token, expiresAt: new Date(now + TOKEN_TTL_MS).toISOString() };
}

/** True for a token issued by `checkPin` that hasn't expired. */
export function requireToken(token?: string, now: number = Date.now()): boolean {
  const expires = token ? tokens.get(token) : undefined;
  if (expires === undefined) return false;
  if (now < expires) return true;
  tokens.delete(token!);
  return false;
}

/** For tests. A demo reset keeps the parent signed in, so it doesn't call this. */
export function clearTokens(): void {
  tokens.clear();
}
