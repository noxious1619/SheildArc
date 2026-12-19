import type { onRequestAsyncHookHandler } from 'fastify';
import type { DatabaseSync } from 'node:sqlite';
import type { Hub } from '../hub';

export interface Ctx {
  db: DatabaseSync;
  hub: Hub;
  now: () => number;
  /** Loads the model in the background. Absent in tests: `buildServer` never reaches for Ollama itself. */
  warmUp?: () => Promise<unknown>;
  /** 🔒 routes: a PIN token, checked before the body is even read. */
  auth: onRequestAsyncHookHandler;
}
