import {
  dateKey, grantSeconds, permissionRequestSchema,
  type PermissionReason, type PermissionRequest,
} from '@shieldarc/shared';
import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { tx } from './db';
import { appendLedger } from './ledger';
import { addGrant } from './policyStore';

interface Row { id: string; at: string; domain: string; reason: string; note: string | null; status: string }

const toRequest = (r: Row): PermissionRequest => permissionRequestSchema.parse({
  id: r.id, at: r.at, domain: r.domain, reason: r.reason, status: r.status,
  ...(r.note === null ? {} : { note: r.note }),
});

/** Carries the HTTP status the route answers with. */
export class DecisionError extends Error {
  constructor(message: string, readonly status: 404 | 409) { super(message); }
}

/** Stores a child's Ask-Permission request as `pending`. */
export function createRequest(
  db: DatabaseSync,
  r: { domain: string; reason: PermissionReason; note?: string },
  now: number = Date.now(),
): PermissionRequest {
  const request = permissionRequestSchema.parse({
    id: randomUUID(), at: new Date(now).toISOString(),
    domain: r.domain, reason: r.reason, note: r.note, status: 'pending',
  });
  db.prepare('INSERT INTO permissions (id, at, domain, reason, note, status) VALUES (?, ?, ?, ?, ?, ?)')
    .run(request.id, request.at, request.domain, request.reason, request.note ?? null, request.status);
  return request;
}

/** Newest first; `status` narrows it (the dashboard asks for `pending`). */
export function listRequests(db: DatabaseSync, status?: PermissionRequest['status']): PermissionRequest[] {
  const sql = `SELECT * FROM permissions${status ? ' WHERE status = ?' : ''} ORDER BY at DESC, rowid DESC`;
  return (db.prepare(sql).all(...(status ? [status] : [])) as unknown as Row[]).map(toRequest);
}

/**
 * Approves or denies a pending request, once. An approval also adds today's grant in the same
 * transaction, so a grant that fails validation leaves the request pending.
 */
export function decide(
  db: DatabaseSync,
  id: string,
  approved: boolean,
  extraMin: number,
  opts: { now?: number; judgeDemoMode?: boolean } = {},
): PermissionRequest {
  const now = opts.now ?? Date.now();
  return tx(db, () => {
    const row = db.prepare('SELECT * FROM permissions WHERE id = ?').get(id) as unknown as Row | undefined;
    if (!row) throw new DecisionError(`unknown permission request: ${id}`, 404);
    if (row.status !== 'pending') throw new DecisionError(`permission request already ${row.status}`, 409);

    const status = approved ? 'approved' : 'denied';
    db.prepare('UPDATE permissions SET status = ?, decided_at = ?, extra_min = ? WHERE id = ?')
      .run(status, new Date(now).toISOString(), approved ? extraMin : null, id);
    const data = { id, domain: row.domain, approved, extraMin: approved ? extraMin : 0 };
    if (approved) {
      addGrant(db, {
        domain: row.domain, extraMin, dateKey: dateKey(new Date(now)),
        expiresAt: new Date(now + grantSeconds(extraMin, opts.judgeDemoMode ?? false) * 1000).toISOString(),
      }, { summary: `Ask Permission approved: ${row.domain} +${extraMin} min`, data });
    } else {
      appendLedger(db, { kind: 'policy', summary: `Ask Permission denied: ${row.domain}`, data });
    }
    return toRequest({ ...row, status });
  });
}
