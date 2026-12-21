import { DatabaseSync } from 'node:sqlite';

/**
 * Every table the backend uses. Created on open, so a fresh file and an existing one behave the same.
 * `usage.seconds` is today's **running total** per domain, not an increment: the extension resends the
 * total on every tick, so the upsert keeps the MAX and a replayed or stale queued message is harmless.
 */
const SCHEMA = `
CREATE TABLE IF NOT EXISTS kv (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS alerts (
  id       TEXT PRIMARY KEY,
  at       TEXT NOT NULL,
  severity TEXT NOT NULL,
  source   TEXT NOT NULL,
  title    TEXT NOT NULL,
  detail   TEXT NOT NULL,
  site     TEXT
);
CREATE INDEX IF NOT EXISTS alerts_at ON alerts (at DESC);
CREATE TABLE IF NOT EXISTS ledger (
  seq       INTEGER PRIMARY KEY AUTOINCREMENT,
  at        TEXT NOT NULL,
  kind      TEXT NOT NULL,
  summary   TEXT NOT NULL,
  data      TEXT,
  prev_hash TEXT NOT NULL,
  hash      TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS permissions (
  id         TEXT PRIMARY KEY,
  at         TEXT NOT NULL,
  domain     TEXT NOT NULL,
  reason     TEXT NOT NULL,
  note       TEXT,
  status     TEXT NOT NULL,
  decided_at TEXT,
  extra_min  INTEGER
);
CREATE TABLE IF NOT EXISTS usage (
  domain   TEXT NOT NULL,
  date_key TEXT NOT NULL,
  seconds  INTEGER NOT NULL,
  PRIMARY KEY (domain, date_key)
);
CREATE TABLE IF NOT EXISTS pin (
  id           INTEGER PRIMARY KEY CHECK (id = 1),
  hash         TEXT NOT NULL,
  salt         TEXT NOT NULL,
  failed       INTEGER NOT NULL DEFAULT 0,
  locked_until TEXT
);
CREATE TABLE IF NOT EXISTS arcade_profile (
  id                INTEGER PRIMARY KEY CHECK (id = 1),
  shield_coins      INTEGER NOT NULL DEFAULT 0,
  literacy_score    INTEGER NOT NULL DEFAULT 0,
  current_streak    INTEGER NOT NULL DEFAULT 0,
  last_played_date  TEXT,
  last_game_id      TEXT,
  unlocked_vehicles TEXT NOT NULL DEFAULT '["street-racer"]',
  equipped_vehicle  TEXT NOT NULL DEFAULT 'street-racer',
  badges            TEXT NOT NULL DEFAULT '[]',
  updated_at        TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS arcade_runs (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  run_id       TEXT NOT NULL UNIQUE,
  game_id      TEXT NOT NULL,
  difficulty   TEXT NOT NULL DEFAULT 'easy',
  score        INTEGER NOT NULL,
  accuracy_pct INTEGER NOT NULL,
  coins_earned INTEGER NOT NULL,
  detail       TEXT NOT NULL,
  created_at   TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS arcade_game_state (
  game_id    TEXT PRIMARY KEY,
  state      TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
`;

/** Opens (and migrates) the database. Pass ':memory:' in tests. */
export function openDb(path: string): DatabaseSync {
  const db = new DatabaseSync(path);
  db.exec('PRAGMA foreign_keys = ON');
  // WAL survives a hard kill mid-demo; it does not apply to an in-memory db.
  if (path !== ':memory:') db.exec('PRAGMA journal_mode = WAL');
  db.exec(SCHEMA);
  return db;
}

const depth = new WeakMap<DatabaseSync, number>();

/**
 * Runs `fn` in a transaction: either every write lands or none does.
 *
 * Re-entrant, because stores call each other (`addAlert` → `appendLedger`, `decide` → `addGrant`)
 * and SQLite has no nested `BEGIN`. The outermost call owns the real transaction; inner calls use a
 * savepoint, so an inner failure rolls back only its own writes and the caller can still carry on.
 */
export function tx<T>(db: DatabaseSync, fn: () => T): T {
  const level = depth.get(db) ?? 0;
  const sp = `sa_sp_${level}`;
  db.exec(level === 0 ? 'BEGIN IMMEDIATE' : `SAVEPOINT ${sp}`);
  depth.set(db, level + 1);
  try {
    const out = fn();
    db.exec(level === 0 ? 'COMMIT' : `RELEASE ${sp}`);
    return out;
  } catch (e) {
    db.exec(level === 0 ? 'ROLLBACK' : `ROLLBACK TO ${sp}; RELEASE ${sp}`);
    throw e;
  } finally {
    depth.set(db, level);
  }
}
