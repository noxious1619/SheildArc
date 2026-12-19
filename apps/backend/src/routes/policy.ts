import { dateKey, domainSchema, grantSeconds, policyPatchSchema, presetIdSchema } from '@shieldarc/shared';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { addGrant, applyPatch, applyPreset, getPolicy } from '../policyStore';
import { getMonitorInput } from '../system';
import type { Ctx } from './context';

const presetBody = z.object({ preset: presetIdSchema });
const grantBody = z.object({ domain: domainSchema, extraMin: z.number().int().min(1).max(240) });

export function policyRoutes(app: FastifyInstance, { db, hub, auth, now }: Ctx): void {
  app.get('/api/policy', async () => getPolicy(db));
  app.post('/api/policy/preset', { onRequest: auth }, async (req) => {
    const policy = applyPreset(db, presetBody.parse(req.body).preset);
    hub.broadcastPolicy();
    return policy;
  });
  /** The dashboard's +5m button. A grant of its own, so it can't race an approval the way a PATCH of the grants list would. */
  app.post('/api/policy/grant', { onRequest: auth }, async (req) => {
    const { domain, extraMin } = grantBody.parse(req.body);
    const t = now();
    const policy = addGrant(db, {
      domain, extraMin, dateKey: dateKey(new Date(t)),
      expiresAt: new Date(t + grantSeconds(extraMin, getMonitorInput().judgeDemoMode) * 1000).toISOString(),
    }, { summary: `Added ${extraMin} min for ${domain}`, data: { domain, extraMin } });
    hub.broadcastPolicy();
    return policy;
  });
  app.patch('/api/policy', { onRequest: auth }, async (req, reply) => {
    const { enableArcade: _ignored, ...patch } = policyPatchSchema.parse(req.body);
    // Unknown fields are stripped by the schema; a body with nothing left would only bump the version.
    if (!Object.keys(patch).length) return reply.code(400).send({ error: 'empty patch' });
    const policy = applyPatch(db, patch);
    hub.broadcastPolicy();
    return policy;
  });
}
