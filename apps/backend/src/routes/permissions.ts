import { permissionReasonSchema, permissionRequestSchema } from '@shieldarc/shared';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { createRequest, decide, listRequests } from '../permissions';
import { getMonitorInput } from '../system';
import type { Ctx } from './context';

const query = z.object({ status: permissionRequestSchema.shape.status.optional() });
const askBody = z.object({ domain: z.string(), reason: permissionReasonSchema, note: z.string().max(280).optional() });
const decisionBody = z.object({ approved: z.boolean(), extraMin: z.number().int().min(0).max(240) });

export function permissionRoutes(app: FastifyInstance, { db, hub, auth, now }: Ctx): void {
  app.get('/api/permissions', async (req) => listRequests(db, query.parse(req.query).status));
  app.post('/api/permissions', async (req) => {
    const request = createRequest(db, askBody.parse(req.body), now());
    hub.broadcast({ type: 'permissionRequest', request });
    return request;
  });
  app.post<{ Params: { id: string } }>('/api/permissions/:id/decision', { onRequest: auth }, async (req) => {
    const { approved, extraMin } = decisionBody.parse(req.body);
    const request = decide(db, req.params.id, approved, extraMin, { now: now(), judgeDemoMode: getMonitorInput().judgeDemoMode });
    hub.broadcast({ type: 'permissionDecision', id: request.id, approved, extraMin: approved ? extraMin : 0, domain: request.domain });
    hub.broadcastPolicy();
    return request;
  });
}
