import { TrustTrapLockedError, trustTrapResultSchema } from '@shieldarc/shared';
import type { FastifyInstance } from 'fastify';
import { getArcadeSnapshot, recordTrustTrapResult } from '../arcadeStore';
import type { Ctx } from './context';

/** Child-facing (no PIN): the data is fictional practice results, never real browsing. */
export function arcadeRoutes(app: FastifyInstance, { db, hub, now }: Ctx): void {
  app.get('/api/arcade/profile', async () => getArcadeSnapshot(db, now()).profile);
  app.get('/api/arcade/trust-trap', async () => getArcadeSnapshot(db, now()));

  app.post('/api/arcade/trust-trap/result', async (req, reply) => {
    const result = trustTrapResultSchema.parse(req.body);
    try {
      const out = recordTrustTrapResult(db, result, now());
      if (!out.duplicate) hub.broadcast({ type: 'arcade', profile: out.snapshot.profile, trustTrap: out.snapshot.trustTrap });
      return out;
    } catch (e) {
      if (e instanceof TrustTrapLockedError) return reply.code(409).send({ error: "Sky's chat unlocks after 3 chats" });
      throw e;
    }
  });
}
