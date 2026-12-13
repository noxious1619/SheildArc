import { alertInputSchema, type Alert, type AlertInput, type AlertSource, type Severity } from '@shieldarc/shared';
import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { tx } from './db';
import { appendLedger } from './ledger';

/** These go in the tamper audit log whatever their severity: they are the record of the shield itself. */
const ALWAYS_LEDGERED: ReadonlySet<AlertSource> = new Set(['tamper', 'pin', 'policy', 'system']);
const LEDGERED_SEVERITY: ReadonlySet<Severity> = new Set(['critical', 'high']);
const DEFAULT_LIMIT = 100;

interface Row { id: string; at: string; severity: string; source: string; title: string; detail: string; site: string | null }

const toAlert = (r: Row): Alert => ({
  id: r.id, at: r.at, severity: r.severity as Severity, source: r.source as AlertSource,
  title: r.title, detail: r.detail, ...(r.site === null ? {} : { site: r.site }),
});

type AlertListener = (a: Alert, db: DatabaseSync) => void;
const listeners = new Set<AlertListener>();

/** Every stored alert, whoever created it (the hub broadcasts them). Returns an unsubscribe function. */
export function onAlertAdded(fn: AlertListener): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/**
 * Validates with the shared schema first, so nothing is stored unless it is allowed. That schema is
 * what keeps a self-harm alert to its fixed texts: the search words can never reach the db or the
 * ledger, even if a content script tries.
 *
 * Alert and ledger write together in one transaction, so the audit log can never disagree with the feed.
 */
export function addAlert(db: DatabaseSync, a: AlertInput, opts: { at?: string } = {}): Alert {
  const input = alertInputSchema.parse(a);
  // `at` is for alerts the extension queued while we were down; the ledger still records when it was appended.
  const alert: Alert = { ...input, id: randomUUID(), at: opts.at ?? new Date().toISOString() };
  tx(db, () => {
    db.prepare('INSERT INTO alerts (id, at, severity, source, title, detail, site) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(alert.id, alert.at, alert.severity, alert.source, alert.title, alert.detail, alert.site ?? null);
    if (LEDGERED_SEVERITY.has(alert.severity) || ALWAYS_LEDGERED.has(alert.source)) {
      appendLedger(db, {
        kind: 'alert',
        summary: alert.title,
        data: { alertId: alert.id, severity: alert.severity, source: alert.source, ...(alert.site ? { site: alert.site } : {}) },
      });
    }
  });
  // After the current (possibly outer) transaction has committed, and never able to roll it back.
  queueMicrotask(() => {
    for (const fn of listeners) {
      try { fn(alert, db); } catch (e) { console.error('alert listener failed:', e); }
    }
  });
  return alert;
}

/** Escapes the LIKE wildcards, so a parent searching for "100%" doesn't match everything. */
const likeLiteral = (q: string) => q.replace(/[\\%_]/g, (c) => `\\${c}`);

export interface AlertFilter { severity?: Severity; source?: AlertSource; q?: string; limit?: number }

/** Newest first. `q` matches the title, the detail or the site, case-insensitively. */
export function listAlerts(db: DatabaseSync, f: AlertFilter = {}): Alert[] {
  const where: string[] = [];
  const args: unknown[] = [];
  if (f.severity) { where.push('severity = ?'); args.push(f.severity); }
  if (f.source) { where.push('source = ?'); args.push(f.source); }
  if (f.q) {
    where.push(`(title LIKE ? ESCAPE '\\' OR detail LIKE ? ESCAPE '\\' OR ifnull(site, '') LIKE ? ESCAPE '\\')`);
    const pattern = `%${likeLiteral(f.q)}%`;
    args.push(pattern, pattern, pattern);
  }
  const sql = `SELECT * FROM alerts${where.length ? ` WHERE ${where.join(' AND ')}` : ''}
    ORDER BY at DESC, rowid DESC LIMIT ?`;
  // rowid breaks ties: two alerts in the same millisecond still come back in insertion order.
  args.push(Math.max(1, Math.min(f.limit ?? DEFAULT_LIMIT, 500)));
  return (db.prepare(sql).all(...(args as never[])) as unknown as Row[]).map(toAlert);
}
