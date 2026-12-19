import { policyPatchSchema, presetIdSchema } from '@shieldarc/shared';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { applyPatch, applyPreset, getPolicy } from '../policyStore';
import type { Ctx } from './context';

const presetBody = z.object({ preset: presetIdSchema });

export function policyRoutes(app: FastifyInstance, { db, hub, auth }: Ctx): void {
  app.get('/api/policy', async () => getPolicy(db));
  app.post('/api/policy/preset', { onRequest: auth }, async (req) => {
    const policy = applyPreset(db, presetBody.parse(req.body).preset);
    hub.broadcastPolicy();
    return policy;
  });
  app.patch('/api/policy', { onRequest: auth }, async (req) => {
    const policy = applyPatch(db, policyPatchSchema.parse(req.body));
    hub.broadcastPolicy();
    return policy;
  });
}
