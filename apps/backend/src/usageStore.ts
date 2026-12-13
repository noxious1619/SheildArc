import type { DatabaseSync } from 'node:sqlite';

/** `seconds` is the day's running total, so keep the highest: a stale queued message can't lower it. */
export function saveUsage(db: DatabaseSync, domain: string, dateKey: string, seconds: number): void {
  db.prepare(`INSERT INTO usage (domain, date_key, seconds) VALUES (?, ?, ?)
    ON CONFLICT(domain, date_key) DO UPDATE SET seconds = MAX(usage.seconds, excluded.seconds)`)
    .run(domain, dateKey, Math.round(seconds));
}

export function listUsage(db: DatabaseSync, dateKey: string): Array<{ domain: string; seconds: number }> {
  return (db.prepare('SELECT domain, seconds FROM usage WHERE date_key = ? ORDER BY domain').all(dateKey) as
    Array<{ domain: string; seconds: number }>).map((r) => ({ domain: r.domain, seconds: r.seconds }));
}
