import type { onRequestAsyncHookHandler } from 'fastify';
import type { DatabaseSync } from 'node:sqlite';
import type { Hub } from '../hub';

export interface Ctx {
  db: DatabaseSync;
  hub: Hub;
  now: () => number;
  /** 🔒 routes: a PIN token, checked before the body is even read. */
  auth: onRequestAsyncHookHandler;
}
