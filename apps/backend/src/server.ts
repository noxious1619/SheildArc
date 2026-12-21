import cors from '@fastify/cors';
import websocket from '@fastify/websocket';
import Fastify, { type FastifyInstance, type onRequestAsyncHookHandler } from 'fastify';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { ZodError } from 'zod';
import { onAlertAdded } from './alertsStore';
import { requireToken } from './auth';
import { openDb } from './db';
import { installEgressCounter } from './egress';
import { createHub } from './hub';
import { DecisionError } from './permissions';
import { aiRoutes } from './routes/ai';
import { alertRoutes } from './routes/alerts';
import { arcadeRoutes } from './routes/arcade';
import { authRoutes } from './routes/auth';
import type { Ctx } from './routes/context';
import { ledgerRoutes } from './routes/ledger';
import { permissionRoutes } from './routes/permissions';
import { policyRoutes } from './routes/policy';
import { systemRoutes } from './routes/system';
import { serveSandbox } from './sandbox';
import { warmUp } from './llm/client';
import { startLlmHealth } from './llm/health';
import { isSeeded, seed } from './seed';
import { getMonitorInput, initSystem } from './system';
import { isChromeRunning, readChromePolicies, startTamperMonitor, type TamperDeps } from './tamper';

/** Fixed by the `key` in the extension's manifest. */
export const EXTENSION_ORIGIN = 'chrome-extension://bbdcakcggjcjgnaibpnoolnejfeiiedd';
/** The only browser origins that may read the API or open the socket. Never the `*.localhost` sandbox. */
const ALLOWED_ORIGINS = ['http://localhost:3000', EXTENSION_ORIGIN];
const SITE_HOST = /^([a-z0-9-]+)\.localhost(?::4000)?$/;
const API_HOST = /^(127\.0\.0\.1|localhost)(:\d+)?$/;
const BACKEND_DIR = fileURLToPath(new URL('..', import.meta.url));

export interface ServerOptions {
  db: DatabaseSync;
  sandboxDir: string;
  now?: () => number;
  /** When given, the tamper monitor runs for as long as the server does. */
  monitor?: Pick<TamperDeps, 'isChromeRunning' | 'readChromePolicies'>;
  /** The local model. Passed in (by `main`) so that `buildServer` itself, and every test, stays model-free. */
  llm?: { warmUp: () => Promise<unknown>; startHealth: (onChange: () => void) => () => void };
}

/** `db` must already be seeded. */
export function buildServer({ db, sandboxDir, now = () => Date.now(), monitor, llm }: ServerOptions): FastifyInstance {
  initSystem(db);
  const app = Fastify();
  const hub = createHub(db, now);
  // JSON only: a cross-site form or no-cors request can't send it without a preflight.
  app.removeContentTypeParser('text/plain');

  app.addHook('onRequest', async (req, reply) => {
    const host = (req.headers.host ?? '').toLowerCase();
    const site = SITE_HOST.exec(host)?.[1];
    if (site) return serveSandbox(reply, sandboxDir, site, req.method, req.url);
    // Any other name pointing at 127.0.0.1 (DNS rebinding) gets nothing.
    if (!API_HOST.test(host)) return reply.code(404).send({ error: 'not found' });
  });

  app.setErrorHandler((err: Error & { statusCode?: number }, _req, reply) => {
    if (err instanceof ZodError) {
      return reply.code(400).send({ error: 'invalid input', issues: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })) });
    }
    if (err instanceof DecisionError) return reply.code(err.status).send({ error: err.message });
    const status = err.statusCode ?? 500;
    if (status >= 500) console.error(err);
    return reply.code(status).send({ error: status >= 500 ? 'internal error' : err.message });
  });

  const auth: onRequestAsyncHookHandler = async (req, reply) => {
    const token = /^Bearer (\S+)$/.exec(req.headers.authorization ?? '')?.[1];
    if (!requireToken(token, now())) return reply.code(401).send({ error: 'sign in with the parent PIN' });
  };
  const ctx: Ctx = { db, hub, now, auth, warmUp: llm?.warmUp };

  app.register(cors, { origin: ALLOWED_ORIGINS, methods: ['GET', 'HEAD', 'POST', 'PATCH'] });
  app.register(websocket, { options: { maxPayload: 64 * 1024 } });
  app.register(async (api) => {
    api.get('/ws', {
      websocket: true,
      // Without this, any web page could open the socket and fake heartbeats. No Origin = a local script or test.
      preValidation: async (req, reply) => {
        const origin = req.headers.origin;
        if (origin !== undefined && !ALLOWED_ORIGINS.includes(origin)) return reply.code(403).send({ error: 'origin not allowed' });
      },
    }, (socket) => hub.add(socket));
    for (const routes of [aiRoutes, policyRoutes, authRoutes, alertRoutes, ledgerRoutes, permissionRoutes, systemRoutes, arcadeRoutes]) routes(api, ctx);
  });

  const unsubscribe = onAlertAdded((alert, alertDb) => {
    if (alertDb !== db) return;
    hub.broadcast({ type: 'alert', alert });
    if (alert.source === 'tamper') hub.broadcastSystem();
  });
  let stopMonitor = () => {};
  app.addHook('onReady', async () => {
    if (monitor) stopMonitor = startTamperMonitor({ ...monitor, db, now, getSystem: getMonitorInput, onState: () => hub.broadcastSystem() });
  });
  let stopHealth = () => {};
  // After listen, and never awaited: startup must not wait for the model to load.
  app.addHook('onListen', async () => {
    if (!llm) return;
    void llm.warmUp().then(() => hub.broadcastSystem(), () => {});
    stopHealth = llm.startHealth(() => hub.broadcastSystem());
  });
  app.addHook('onClose', async () => { stopMonitor(); stopHealth(); unsubscribe(); });
  return app;
}

export async function main(): Promise<void> {
  installEgressCounter();
  const dbPath = resolve(BACKEND_DIR, process.env.SHIELDARC_DB ?? 'data/shieldarc.db');
  mkdirSync(dirname(dbPath), { recursive: true });
  const db = openDb(dbPath);
  if (!isSeeded(db)) seed(db, { pin: process.env.SHIELDARC_PIN ?? '1234' });
  const app = buildServer({
    db,
    sandboxDir: resolve(BACKEND_DIR, process.env.SANDBOX_DIR ?? '../sandbox'),
    monitor: { isChromeRunning, readChromePolicies },
    llm: { warmUp, startHealth: (onChange) => startLlmHealth({ onChange }) },
  });
  await app.listen({ host: '127.0.0.1', port: 4000 }); // loopback only, never 0.0.0.0
  console.log('ShieldArc backend on http://127.0.0.1:4000');
  const stop = async () => {
    await app.close();
    db.close();
    process.exit(0);
  };
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
