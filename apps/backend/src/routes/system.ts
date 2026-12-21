import { dateKey, dateKeySchema } from '@shieldarc/shared';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { addAlert } from '../alertsStore';
import { getArcadeSnapshot } from '../arcadeStore';
import { getState, resetDemo, setDevMode, setGracefulPause, setJudgeDemo } from '../system';
import { listUsage } from '../usageStore';
import type { Ctx } from './context';

const pauseBody = z.object({ minutes: z.number().int().min(1).max(30), reason: z.string().trim().min(1).max(100) });
const toggleBody = z.object({ enabled: z.boolean() });
const usageQuery = z.object({ dateKey: dateKeySchema.optional() });

export function systemRoutes(app: FastifyInstance, { db, hub, auth, now, warmUp }: Ctx): void {
  app.get('/api/system/state', async () => getState(now()));
  app.get('/api/usage', async (req) => listUsage(db, usageQuery.parse(req.query).dateKey ?? dateKey(new Date(now()))));

  app.post('/api/system/graceful-pause', { onRequest: auth }, async (req) => {
    const { minutes, reason } = pauseBody.parse(req.body);
    setGracefulPause(minutes, now());
    // An alert as well, so the pause is on record in the ledger.
    const title = `Graceful pause: ${reason}, ${minutes} min`;
    addAlert(db, { severity: 'info', source: 'system', title, detail: 'Tamper alerts are paused by the parent.' });
    hub.broadcastSystem();
    return getState(now());
  });

  for (const [path, set] of [['dev-mode', setDevMode], ['judge-demo', setJudgeDemo]] as const) {
    app.post(`/api/system/${path}`, { onRequest: auth }, async (req) => {
      set(toggleBody.parse(req.body).enabled);
      hub.broadcastSystem();
      return getState(now());
    });
  }

  app.post('/api/system/reset-demo', { onRequest: auth }, async () => {
    const result = await resetDemo(db, { now: now() });
    // Order matters: the extension clears its state on `demoReset`, then trusts the next policy.
    hub.broadcast({ type: 'demoReset', at: new Date(now()).toISOString() });
    hub.broadcastPolicy();
    hub.broadcastSystem();
    hub.broadcast({ type: 'arcade', ...getArcadeSnapshot(db, now()) });
    // Not awaited: the reset's `ms` must not include loading the model. `system` goes out again when it settles.
    warmUp?.().then(() => hub.broadcastSystem(), () => {});
    return result;
  });
}
